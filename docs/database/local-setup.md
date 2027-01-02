# Local database configuration

For a new checkout, use [Compose or an existing MySQL server](../development/local-development.md). The private native helper is optional.

## Existing installations

The app and scripts use `.local/db/` by default. If your private files are already there,
no changes are needed. Explicit key and demo account paths still work.

Before setup or seeding, locate your existing profile with `ls -d .local/*/data-keys.json`
from the repository root. If it lives elsewhere, move it once as follows.

1. Stop the app and back up the database, matching keys and demo credentials. For a repository-managed
   native server, run `python3 scripts/native_mysql.py backup` and then `python3 scripts/native_mysql.py stop`
   from the previous checkout. Take a separate copy of the stopped profile.
2. Move the whole profile directory to `.local/db/` only if the destination does not exist.
   Never combine profiles. Leave Docker volumes, Compose secrets and external MySQL data in place.
3. Update paths in private launchers and environment variables. For native MySQL, update
   `datadir`, `socket`, `pid-file` and `log-error` in `my.cnf` and any paths in `connection.json`.
   Recreate any Python virtual environment that was inside the moved directory.
4. Start the database with its usual launcher. For native MySQL, run
   `python3 scripts/native_mysql.py start` followed by `python3 scripts/native_mysql.py status`.
   Check the table counts and sign in with an existing account before resuming development.

This path change requires no schema migration, reset or reseed.

## Missing data keys

ASP.NET checks `ONLINESTORE_DATA_KEYS_FILE` first. Without that setting it searches the current directory and its parents for `.local/db/data-keys.json`. A configured path must point to a readable file.

- **Fresh database** — run `python3 scripts/init_data_keys.py` from the repository root before migrating.
- **Existing data** — restore the matching key file from a private backup. Newly generated keys cannot decrypt old records.
- **Published app** — use the private paths in the [release profile](../development/release-state.md). Keep keys outside the published files.

## Private native helper

Only use [native_mysql.py](../../scripts/native_mysql.py) on a machine already configured with
`.local/db/connection.json` for the local `onlinestore` database on `127.0.0.1`.
This helper expects a native MySQL installation, operator credentials and a Python environment
with [the native dependencies](../../scripts/requirements-database.txt). Compose and User Secrets do not create this profile.

From the repository root, run `python3 scripts/native_mysql.py status` in that environment.
If it fails, check the private profile, server, port and selected Python interpreter.
The commands below use that same executable and script.

| Command | Effect |
| --- | --- |
| `start`, `stop` | Start or stop the configured native MySQL instance |
| `backup` | Save the database, existing keys, demo credentials and default invoice files to a private folder |
| `migrate` | Apply pending EF migrations |
| `seed` | Apply the full demo seed, equivalent to the application's `--seed-demo` |
| `run` | Launch ASP.NET with the native database settings |
| `test` | Run the backend suite against the separate disposable `onlinestore_tests` database |

The [rehearsal reset](../development/demo-data.md#restore-a-clean-rehearsal) recreates local data. Use it only when intentionally discarding that rehearsal. Back up any chat attachments and custom storage separately.
