"""Private database files shared by the setup, native MySQL and browser tools."""
from pathlib import Path


def database_directory(root):
    local = Path(root) / ".local"
    legacy = local / "db-redesign"
    # Never split an existing installation's credentials, keys and server files.
    return legacy if legacy.is_dir() else local / "database"
