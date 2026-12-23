#!/usr/bin/env python3
"""Launch releases with stable private state; back up/restore a stopped local demo."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

IDENTIFIER = re.compile(r"^[A-Za-z0-9_]+$")


def private_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
        json.dump(value, stream, indent=2)
        stream.write("\n")


def profile(path):
    path = Path(path).resolve()
    if os.name == "posix" and path.stat().st_mode & 0o077:
        raise ValueError("The private profile must have mode 600.")
    config = json.loads(path.read_text())
    if config.get("host") not in ("127.0.0.1", "localhost"):
        raise ValueError("This demo operator only accepts local MySQL.")
    if not IDENTIFIER.fullmatch(config["database"]) or not 1 <= int(config["port"]) <= 65535:
        raise ValueError("Invalid database target.")
    state = Path(config["dataRoot"])
    if not state.is_absolute() or state.is_symlink():
        raise ValueError("dataRoot must be an absolute private directory, not a symbolic link.")
    config["dataRoot"] = str(state.resolve())
    return config


def environment(config, release):
    release = Path(release).resolve()
    state = Path(config["dataRoot"]).resolve()
    if state == release or release in state.parents or "wwwroot" in state.parts:
        raise ValueError("Keep dataRoot outside the release and every wwwroot directory.")
    if not (state / "keys.json").is_file():
        raise ValueError("Private data keys are missing; restore the matching keys, never rotate them on restart.")
    for name in ("invoices", "chat-attachments"):
        folder = state / name
        if folder.is_symlink():
            raise ValueError("Private storage must not be a symbolic link.")
        folder.mkdir(exist_ok=True, mode=0o700)
    def quoted(value):
        return '"' + str(value).replace('"', '""') + '"'
    env = os.environ.copy()
    env.update(ASPNETCORE_ENVIRONMENT="Development", MySql__ServerVersion=config.get("serverVersion", "8.4.13"),
               ConnectionStrings__DefaultConnection="Server={};Port={};Database={};User ID={};Password={}".format(
                   config["host"], config["port"], config["database"], quoted(config["user"]), quoted(config["password"])),
               ONLINESTORE_DATA_KEYS_FILE=str(state / "keys.json"),
               Invoices__StoragePath=str(state / "invoices"), ChatAttachments__StoragePath=str(state / "chat-attachments"),
               ONLINESTORE_DEMO_ACCOUNTS_FILE=str(state / "demo-accounts.json"),
               ASPNETCORE_URLS=config.get("url", "http://127.0.0.1:5200"))
    # Restore/rehearsal does not contact a real mailbox unless explicitly configured.
    env["Email__Transport"] = "Local"
    if config.get("smtpFile"):
        from smtp_config import smtp_environment
        smtp_env = dict(env, ONLINESTORE_SMTP_FILE=config["smtpFile"])
        smtp_env.pop("Email__Transport", None)
        env.update(smtp_environment(release, smtp_env))
    return env


def database(config):
    import pymysql
    return pymysql.connect(host=config["host"], port=int(config["port"]), user=config["user"],
                           password=config["password"], database=config["database"], autocommit=True)


def mysql_command(config, command):
    executable = str(Path(config["mysqlBin"]) / command) if config.get("mysqlBin") else shutil.which(command)
    if not executable:
        raise ValueError("Install MySQL client tools or set mysqlBin in the private profile.")
    env = os.environ.copy()
    env["MYSQL_PWD"] = config["password"]
    args = [executable, "--host=" + config["host"], "--port=" + str(config["port"]), "--user=" + config["user"]]
    return args, env


def safe_files(root):
    root = Path(root)
    if root.is_symlink():
        raise ValueError("Symbolic links are not allowed in private state.")
    for path in root.rglob("*"):
        if path.is_symlink():
            raise ValueError("Symbolic links are not allowed in private state.")
        if path.is_file():
            yield path


def digest(path):
    with path.open("rb") as stream:
        value = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(block)
        return value.hexdigest()


def backup(config, destination, stopped):
    if not stopped:
        raise ValueError("Stop all app/worker processes and pass --app-stopped before backing up.")
    state, destination = Path(config["dataRoot"]), Path(destination).resolve()
    if destination == state or state in destination.parents or destination in state.parents:
        raise ValueError("The backup must be outside dataRoot.")
    files = list(safe_files(state))
    if not (state / "keys.json").is_file():
        raise ValueError("Cannot back up without the matching data keys.")
    destination.mkdir(mode=0o700, parents=True, exist_ok=False)
    args, env = mysql_command(config, "mysqldump")
    try:
        dump = destination / "database.sql"
        with os.fdopen(os.open(dump, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as output:
            subprocess.run(args + ["--single-transaction", "--no-tablespaces", "--set-gtid-purged=OFF", "--hex-blob",
                                   "--routines", "--triggers", config["database"]], env=env, stdout=output,
                           stderr=subprocess.PIPE, check=True)
        for source in files:
            target = destination / "state" / source.relative_to(state)
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            shutil.copyfile(source, target)
            target.chmod(0o600)
        hashes = {str(p.relative_to(destination).as_posix()): digest(p) for p in safe_files(destination)}
        private_json(destination / "manifest.json", {"version": 1, "sourceDatabase": config["database"], "files": hashes})
    except Exception:
        shutil.rmtree(destination)
        raise


def verify_bundle(bundle):
    bundle = Path(bundle)
    if bundle.is_symlink():
        raise ValueError("A backup bundle must not be a symbolic link.")
    manifest = json.loads((bundle / "manifest.json").read_text())
    if manifest.get("version") != 1:
        raise ValueError("Unsupported backup format.")
    files = manifest["files"]
    actual = {p.relative_to(bundle).as_posix() for p in safe_files(bundle)} - {"manifest.json"}
    if set(files) != actual or not {"database.sql", "state/keys.json"} <= actual:
        raise ValueError("Backup file list is incomplete or contains unexpected files.")
    for name, expected in files.items():
        path = Path(name)
        if path.is_absolute() or ".." in path.parts or (name != "database.sql" and not name.startswith("state/")):
            raise ValueError("Invalid backup path.")
        if digest(bundle / path) != expected:
            raise ValueError("Backup integrity check failed.")
    return manifest


def restore(config, bundle, target_database):
    manifest = verify_bundle(bundle)
    name = config["database"]
    if name != target_database or not name.endswith(("_restore", "_tests")) or name == manifest["sourceDatabase"]:
        raise ValueError("Restore requires a different, explicitly named local *_restore or *_tests database.")
    state = Path(config["dataRoot"])
    if state.exists() and (state.is_symlink() or any(state.iterdir())):
        raise ValueError("Restore dataRoot must be new or empty.")
    with database(config) as db:
        with db.cursor() as cursor:
            cursor.execute("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s", (name,))
            if cursor.fetchone()[0]:
                raise ValueError("Restore database must already exist and contain no tables.")
    args, env = mysql_command(config, "mysql")
    with (Path(bundle) / "database.sql").open("rb") as source:
        subprocess.run(args + [name], env=env, stdin=source, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    for source in safe_files(Path(bundle) / "state"):
        target = state / source.relative_to(Path(bundle) / "state")
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        shutil.copyfile(source, target)
        target.chmod(0o600)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    launch = commands.add_parser("run")
    launch.add_argument("release", type=Path)
    save = commands.add_parser("backup")
    save.add_argument("destination", type=Path)
    save.add_argument("--app-stopped", action="store_true")
    load = commands.add_parser("restore")
    load.add_argument("bundle", type=Path)
    load.add_argument("--target-database", required=True)
    args = parser.parse_args()
    config = profile(args.profile)
    if args.command == "run":
        release = args.release.resolve()
        subprocess.run(["dotnet", str(release / "OnlineStore.dll")], cwd=release,
                       env=environment(config, release), check=True)
    elif args.command == "backup":
        backup(config, args.destination, args.app_stopped)
        print("Matching database, private files and keys backed up. Keep the bundle private.")
    else:
        restore(config, args.bundle, args.target_database)
        print("Restored into the explicitly selected empty isolated target. Source data retained.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except Exception:
        print("Release-state operation failed. Check the private profile, stopped workers, target and backup; no secret was logged.", file=sys.stderr)
        sys.exit(1)
