# Keep private state across releases (SCRUM-258)

A release directory contains code and public assets, not the only copy of invoices, support files or database data keys.
`scripts/release_state.py` uses one stable private data directory when starting any published release. It also backs up
and restores the matching database and private files. Install `scripts/db_redesign/requirements.txt` in a virtualenv
and make `dotnet`, `mysql` and `mysqldump` available (or set `mysqlBin`).

Create an ignored profile, for example `.local/release-profile.json`, with mode 600. Supply your own local database
credentials; do not paste them into Git, Jira or shell arguments:

```json
{
  "host": "127.0.0.1",
  "port": 3306,
  "database": "onlinestore",
  "user": "your-local-user",
  "password": "set-locally",
  "dataRoot": "/absolute/private/siesta-state",
  "url": "http://127.0.0.1:5200"
}
```

Stop all app and worker processes. For an existing database, explicitly copy its matching data key file to
`dataRoot/keys.json`, its existing invoice directory to `dataRoot/invoices`, and valid chat files to
`dataRoot/chat-attachments`. Preserve file names and all key versions. Do not generate replacement keys for
existing data. Keep directories mode 700 and files mode 600. A new isolated database may use
`scripts/init_data_keys.py /absolute/private/siesta-state/keys.json` once before migration/seeding.
Files are never copied implicitly out of a prior release.

```sh
dotnet publish OnlineStore -c Release -o .local/releases/candidate-a
python3 scripts/release_state.py --profile .local/release-profile.json run .local/releases/candidate-a
# Stop it before changing releases, then run candidate-b with the same profile.
```

The launcher passes the connection, existing keys, invoice and chat directories through the process environment.
It refuses state under the release or a `wwwroot` directory. No connection string or key is printed. Mail defaults
to the local transport. To use a real configured inbox, add `smtpFile` with the absolute path of your private SMTP
JSON (same shape as `.local/smtp.json`). Never put that file or its credentials in a backup intended for sharing.
The state directory should hold only data keys, protected files and optional private demo account credentials.

## Backup and restore

Stop **all** application/dispatcher processes first; `--app-stopped` is an operator assertion, not automatic process
or remote-host detection. This prevents a database/file mismatch while a payment or upload is being committed.
No schema changes should run during the backup. The command refuses an existing destination and symlinks.

```sh
python3 scripts/release_state.py --profile .local/release-profile.json backup .local/backups/candidate-a --app-stopped
```

The private bundle contains `database.sql`, `state/` (including matching keys) and a SHA-256 file manifest. It is
sensitive and must be kept outside Git and public storage. The manifest detects accidental corruption; it is not
a signature or a defense against someone who can replace the backup and manifest together.

Create a **different, empty local database** ending in `_restore` or `_tests`, and a second mode-600 profile pointing
to that database and a new/empty dataRoot. Use the MySQL operator to create/grant that target; the restore command
never drops a database. It refuses the source database, existing tables, nonempty state, missing/extra/changed files
and symbolic links before importing.

```sh
python3 scripts/release_state.py --profile .local/restore-profile.json restore .local/backups/candidate-a --target-database onlinestore_restore
python3 scripts/release_state.py --profile .local/restore-profile.json run .local/releases/candidate-a
```

If a restore fails mid-import, leave the original source untouched and provision a new empty isolated target before
retrying; MySQL DDL cannot be rolled back as one transaction. Log in afresh, read a customer profile and download
both an invoice and a chat attachment; another customer must get 404. Verify the matching schema migration level
before deploying a newer candidate. Missing/corrupt chat files remain 404; missing invoice PDFs follow the invoice
service's existing regeneration policy, so a successful invoice request alone is not proof that the old file survived.
Compare its bytes and the restored files too.

## Verification

`test_release_state.py` covers release-independent paths, missing-key refusal, unsafe locations/permissions,
stopped-worker acknowledgement, corrupted/missing bundles, symlinks, unsafe/nonempty restore targets and passing
MySQL passwords outside process arguments. A disposable MySQL rehearsal also creates a real paid invoice and
private PDF upload, rebuilds to a second directory, then restores the database/files/keys to a separate database.
It checks fresh login/profile, identical PDF/attachment bytes and another customer's 404 responses after both moves.
No live demo database or mailbox is involved.
