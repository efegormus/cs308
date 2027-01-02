# Database

Siesta uses **MySQL 8** with **29 application tables** and one view, `vw_DeliveryList`. EF Core maintains a separate `__EFMigrationsHistory` table. Compose and CI run MySQL 8.4.13.

[ER diagrams](er-diagrams.md) · [Data dictionary](data-dictionary.md) · [Design decisions](design-decisions.md) · [Application mappings](migration-notes.md)

## Where to look

| Question | Source |
| --- | --- |
| Which tables and constraints get created? | [EF migrations](../../OnlineStore/Data/Migrations/), starting with the [baseline SQL](../../OnlineStore/Data/Migrations/20261109112431_RedesignedStore.cs) |
| How does C# map to those tables? | [Domain models](../../OnlineStore/Models/), [StoreDbContext](../../OnlineStore/Data/StoreDbContext.cs) and [EF configuration](../../OnlineStore/Data/StoreModelConfiguration.cs) |
| What gets loaded for a demo? | [Seed catalog](../../SeedData/seed-products.json), [seed commands](../../OnlineStore/Seeding/) and [demo scenarios](../development/demo-data.md) |
| Where do I configure local access? | [Local development](../development/local-development.md) and [key troubleshooting](local-setup.md) |

## Choose a migration path

| Starting point | Action |
| --- | --- |
| Empty local database | Follow [local development](../development/local-development.md) to create keys and apply all migrations. |
| Existing `RedesignedStore` baseline | Stop workers, retain a [matching backup](../development/release-state.md) and apply pending migrations. See [wishlist outbox upgrade](outbox-upgrade.md). |
| Earlier 23-table installation | Keep the old installation and backups. Use a separate empty database for the new baseline. There is no in-place conversion. |

Startup does not apply migrations. Use the migration command for the selected [database connection](../development/local-development.md#choose-the-route-that-owns-your-database). Never apply a second baseline over an existing schema.

## Generate SQL

The [migration chain](../../OnlineStore/Data/Migrations/) is the source of truth. To inspect the full SQL, run these commands from the repository root with the development connection and key file configured. The output goes into the ignored `.local/` directory.

```sh
dotnet tool restore
dotnet ef migrations script --project OnlineStore --context StoreDbContext --output .local/siesta-schema.sql -- --environment Development
```

Generating the script does not execute it. It includes the baseline, migration history and forward upgrades. A reference to an earlier design file in a historical SQL comment has no effect on the generated schema.

For model checks and new migrations see [EF Core migrations](../development/local-development.md#ef-core-migrations).
