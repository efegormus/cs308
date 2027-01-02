# Local development

Install Git, the .NET 8 SDK, Python 3.9+, and either **Docker with Compose
v2 and a running engine**, or an existing local MySQL 8.0.16+ server.
Install Node.js 22.22+ and npm for React. ASP.NET Core serves the built React app
and the API from the same origin. See [React hosting](react-hosting.md).

## Keys and existing data

Run commands from the repository root. For a **new** database, `python3 scripts/init_data_keys.py`
creates `.local/database/data-keys.json`. Older installations retain their [existing profile](../database/local-setup.md#existing-installations). For existing data, restore the original file or
set `ONLINESTORE_DATA_KEYS_FILE` to its private path. Replacing keys makes existing encrypted
values unreadable. Keep matching keys, files and [database backups](release-state.md) together.

The 29-table baseline supports forward migrations, including the [wishlist outbox update](../database/outbox-upgrade.md).
Stop workers and back up before migrating. The old 23-table schema has no in-place conversion.
Keep the original database intact and prepare a separate empty instance for the new schema.

## Choose the route that owns your database

| Existing setup | Database configuration | Start the application |
| --- | --- | --- |
| Compose created by `scripts/dev.py setup` | `.local/dev.json` and `.local/mysql-password` | `python3 scripts/dev.py run` |
| An existing MySQL server configured with ASP.NET User Secrets | `ConnectionStrings:DefaultConnection` in User Secrets | `dotnet run --project OnlineStore --launch-profile http` |

If this machine uses `.local/database/connection.json` with `native_mysql.py`, see the
[private native helper](../database/local-setup.md#private-native-helper) before choosing a launcher.

The database commands in `dev.py` always inject the Compose connection string
into the child process. Environment configuration overrides User Secrets. Do not
use `dev.py run`, `migrate`, `seed`, `seed-demo` or `role` for the User Secrets
route: an unrelated `.local/mysql-password` can cause “Access denied for user
'onlinestore'” even when the User Secrets connection works. Do not overwrite
password files or reset a database to fix this configuration mix-up.
`frontend-build`, `frontend` and `check` do not load database credentials and can
be used with either route.

## Docker Compose

Follow the [quick start](../../README.md#run-locally). The `setup` command checks prerequisites,
creates private credentials and keys on first run, restores the solution, starts MySQL, applies migrations,
seeds the demo and builds React. It preserves the configured port and existing keys on subsequent runs.
Back up existing data before applying upgrades. For an existing native MySQL server, use the instructions below instead.

To run individual steps on a **fresh** Compose installation, use the following sequence.

```sh
python3 scripts/dev.py init
python3 scripts/init_data_keys.py
dotnet restore cs308.sln
python3 scripts/dev.py database
python3 scripts/dev.py migrate
python3 scripts/dev.py seed-demo
python3 scripts/dev.py frontend-build
```

The full demo uses
`python3 scripts/dev.py seed-demo`. Use `python3 scripts/dev.py seed` instead for just the catalog.
After the initial setup, start MySQL with `python3 scripts/dev.py database` and ASP.NET with
`python3 scripts/dev.py run`. Run `python3 scripts/dev.py migrate` when new migrations arrive.

The helper creates independent random application/root passwords in ignored
`.local/` files with private permissions. It passes the application connection
string through the child environment; it never prints secrets or places them
in command arguments. `init` is idempotent and refuses partial/mismatched
configuration instead of overwriting credentials for an existing database.
New files use LF endings. For existing CRLF application-password files, the
helper preserves the trailing carriage return used by the MySQL image when it
reads the secret; do not normalize or replace a secret for a database that
already has data.

Compose pins `mysql:8.4.13`, uses file-backed secrets, waits for an authenticated
SELECT 1 health check, binds only 127.0.0.1 and persists data in `mysql-data`.
Its image configuration follows the
[official MySQL image](https://hub.docker.com/_/mysql) (`*_PASSWORD_FILE`).
See [MySQL downloads](https://dev.mysql.com/downloads/mysql/8.4.html) for native
server distributions. The application's existing Pomelo configuration is reused.

To use a different host port before initialization:

```sh
python3 scripts/dev.py setup --port 33306
```

The helper passes MYSQL_PORT to Compose. When invoking Compose directly, use the
same value: `MYSQL_PORT=33306 docker compose ...`. Changing the host port later
requires editing `.local/dev.json` and recreating the service; stored credentials
must still match its persistent volume.

Stop the services with `python3 scripts/dev.py stop`; database contents remain.
Do not delete `.local/` while retaining a database volume that uses those secrets.
Changing secret files does not rotate the password inside an initialized MySQL
volume. No database/user credentials or staff passwords are committed.

## Existing MySQL route

Use MySQL 8.0.16 or later, InnoDB tables, `utf8mb4`, and strict SQL mode. The
schema uses `utf8mb4_0900_ai_ci` and enforced check constraints; MariaDB
is not supported by this schema.

Have a local MySQL administrator create a dedicated development database named
`onlinestore` with character set `utf8mb4` and collation `utf8mb4_0900_ai_ci`.
Create a separate database user with privileges on that database only. Applying
the initial migration requires permission to create tables and indexes,
references, and migration-history records; subsequent application access needs
SELECT, INSERT, UPDATE, and DELETE. Rolling a migration back (`Down`) also needs
the DROP privilege. Do not point development migration commands
at a shared or production database.

For a local server reached over TCP at `127.0.0.1`, an administrator can run
the following once. Replace both placeholders locally; these are not real
credentials. Reuse existing accounts and databases when available.

```sql
CREATE DATABASE onlinestore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER '<db-user>'@'127.0.0.1' IDENTIFIED BY '<db-password>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, CREATE VIEW
    ON onlinestore.* TO '<db-user>'@'127.0.0.1';
```

Store your connection string outside the repository using ASP.NET Core User
Secrets. The project already has a `UserSecretsId`; no `init` command is needed.
Replace the placeholders below locally; do not commit the actual value:

```sh
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=127.0.0.1;Port=3306;Database=onlinestore;User ID=<db-user>;Password=<db-password>" --project OnlineStore
```

User Secrets loads in the Development environment and stores values in your
user profile, outside Git. It is a local development facility, not an encrypted
production secret store. You can also use your IDE's Manage User Secrets UI to
avoid placing a real password in shell history.

For deployment or other environments, supply `ConnectionStrings__DefaultConnection`
through the environment or your platform's secret configuration. The tracked
`appsettings.json` contains an empty connection string.

`MySql:ServerVersion` is the SQL feature target, set to `8.0.16` in `appsettings.json`, the schema's
minimum version. Set it to your team's actual server version using configuration
or `MySql__ServerVersion`. Keep the same target when generating and applying
migrations. An explicit version avoids connecting to MySQL during migration
generation. The application registers the existing `StoreDbContext` as a scoped
service using Pomelo 8.0.3 and EF Core 8.0.32. Missing connection configuration,
malformed strings, missing database names, and unsupported server-version settings stop
startup with a configuration error.

The connection is configured with `DateTimeKind=Utc` to materialize database
timestamps as UTC. Write UTC `DateTime` values. Sensitive-data logging is not
enabled. Registering the context does not open a connection or apply migrations;
database operations connect when needed.

### Migrate and run

For a fresh database, initialize the keys first. For an existing database, use the matching keys
as described [above](#keys-and-existing-data) and skip the first line.

```sh
python3 scripts/init_data_keys.py
dotnet tool restore
dotnet restore cs308.sln
dotnet ef database update --project OnlineStore -- --environment Development
dotnet run --project OnlineStore --launch-profile http -- --seed-demo
python3 scripts/dev.py frontend-build
dotnet run --project OnlineStore --launch-profile http
```

Leave the server running and use `python3 scripts/dev.py check` in another terminal.
It reads the categories and products from MySQL. `/api/health` only checks application liveness.

The `http` launch profile selects Development and loads this project's User
Secrets. The migration command explicitly selects the same environment. Start
the existing MySQL service separately; these commands do not start Docker or
create a database/user. Provision the empty database/user first, as shown above. `--seed-demo` installs the full role/order fixtures; `--seed` installs
only the catalog. Keep the data-key file with its database: do not regenerate
keys for existing encrypted data.

For updates to existing product images, see [catalog sync](demo-data.md).
Back up before applying it. Sync can change edited prices and stock.
If a shell already exports `ConnectionStrings__DefaultConnection`, remove that
stale override before using User Secrets; do not paste connection strings into
issues, screenshots or shared commands.

User Secrets load in Development only. Outside that environment supply
ConnectionStrings__DefaultConnection and MySql__ServerVersion through a secret
manager/environment. Do not use the helper against a shared or production server.

On Windows the helper starts the file it finds on the PATH (for example `npm.cmd`), so
`py scripts/dev.py frontend-build` works the same as `npm --prefix frontend run build`.
Migrations are explicit; ordinary startup does not create tables or seed data.

## EF Core migrations

The initial migration and `StoreDbContextModelSnapshot` are included under
`OnlineStore/Data/Migrations`. Do not create a second initial migration.
With configuration supplied, these commands inspect the model without a live
MySQL connection:

```sh
dotnet ef dbcontext info --project OnlineStore --context StoreDbContext -- --environment Development
dotnet ef migrations has-pending-model-changes --project OnlineStore --context StoreDbContext -- --environment Development
```

To inspect the current SQL, follow [Generate SQL](../database/README.md#generate-sql). For an intentional schema change, generate a new migration from the repository root.

```sh
dotnet ef migrations add <DescriptiveName> --project OnlineStore --context StoreDbContext --output-dir Data/Migrations -- --environment Development
```

Review the generated SQL before running `database update`. Startup does not call
`EnsureCreated` or automatically run migrations. See
[the schema documentation](../database/README.md) for tables, constraints,
relationships, and database verification steps. Database reads/writes and
constraint enforcement need a running MySQL instance; generating a script or
calling `/api/health` does not validate them.

## Real MySQL integration tests

The normal suite uses InMemory and separately tests database failure paths. It
does not enforce SQL constraints. MySqlIntegrationTests also apply the migration
chain, run the seed loader twice, preserve modified inventory, and exercise actual
MySQL FK/check/unique/length/delete and historical-price behavior.

Create a dedicated disposable local database with a name ending in `_tests` and
give a test-only user migration/read/write permissions on that database. Set
`ONLINESTORE_TEST_MYSQL` to its connection string through your local secret
configuration, then run:

```sh
dotnet test cs308.sln --filter FullyQualifiedName~MySql
```

These tests **delete rows** from the named database. They refuse non-local hosts
and database names without the `_tests` suffix. They are explicitly skipped when
the variable is absent, so a normal unit run cannot be mistaken for MySQL proof.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| docker not found / daemon unavailable | Install Docker with Compose v2 and start its engine; `docker info` must succeed |
| Port 3306 already used | Choose another host port at init, or stop the conflicting local service |
| MySQL unhealthy | `docker compose ps` and `docker compose logs mysql`; allow first-start initialization to finish |
| Access denied with `dev.py run`, but `dotnet run` works | You are using the User Secrets route with the Compose launcher; use `dotnet run --project OnlineStore --launch-profile http` |
| Access denied after editing secrets | Secret files and initialized volume disagree; restore the original secrets or intentionally rotate the database user password |
| Missing connection configuration | Use the helper, or load User Secrets in Development / the documented environment variable |
| Table does not exist / API 503 | Apply all migrations; confirm database/server version and MySQL health |
| Empty catalog | Run the explicit seed command in Development and query `/api/products` |
| --seed exits with database error | Confirm credentials, connectivity and migration state; errors intentionally omit connection details |
| Session not retained outside Development | Use HTTPS; production session cookies are Secure |
| Staff permission denied | Use the trusted role command (`python3 scripts/dev.py role email@example.com ProductManager`), then log in again |
| Browser API blocked by CORS | Open the page from ASP.NET Core, not file:// or an unrelated static server. Same-origin development needs no CORS |

## React development and publishing

For hot reload, keep the backend on port 5200 and start [Vite](../../frontend/README.md) in a
second terminal. For one-server builds, publishing and route fallback see [React hosting](react-hosting.md).
