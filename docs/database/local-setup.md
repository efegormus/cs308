# Local database configuration

For a new checkout, use [Compose or an existing MySQL server](../development/local-development.md). The private native helper is optional.

## Existing installations

Fresh installations use `.local/database/`. If `.local/db-redesign/` already exists, the application and tools keep using that directory for the full profile, including keys, credentials and backups. Keep it in place. Older scripts can still invoke `scripts/redesign_db.py`, which forwards to the native MySQL helper.

## Missing data keys

ASP.NET checks `ONLINESTORE_DATA_KEYS_FILE` first. Without that setting it searches the current directory and its parents for `.local/database/data-keys.json`. A configured path must point to a readable file.

- **Fresh database** — run `python3 scripts/init_data_keys.py` from the repository root before migrating.
- **Existing data** — restore the matching key file from a private backup. Newly generated keys cannot decrypt old records.
- **Published app** — use the private paths in the [release profile](../development/release-state.md). Keep keys outside the published files.

## Private native helper

Only use [native_mysql.py](../../scripts/native_mysql.py) on a machine already configured with
`.local/database/connection.json` for the local `onlinestore` database on `127.0.0.1`.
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
