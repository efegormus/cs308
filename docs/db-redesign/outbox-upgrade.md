# Updating an existing email outbox (SCRUM-257)

SCRUM-233 added wishlist deliveries to the fresh-install baseline. Databases that already applied that baseline
still need `20261222170000_WishlistOutboxUpgrade`. Do not delete migration history, recreate the database or
rotate personal-data keys to apply it.

Stop application workers, retain a matching database/files/key backup, configure the usual private database
connection and data keys, then run from the repository root:

```sh
dotnet tool restore
dotnet ef database update --project OnlineStore
dotnet ef migrations list --project OnlineStore
```

Start the application only after the update succeeds. The upgrade adds a missing `DiscountId`, index and foreign
key independently and replaces the kind check with the invoice/refund/wishlist rule. It leaves paid orders,
protected recipient bytes, invoice files and queued deliveries intact. A fresh database, the old schema and an
installation repaired manually all converge to the same schema. Repeating `database update` does nothing.

MySQL DDL commits implicitly. If an update is interrupted between DDL commands, leave workers stopped and repeat
the same update: each optional object is inspected before creation and the check is rebuilt. Do not run two migration
processes concurrently. The database migrator needs the usual CREATE/ALTER/index/reference permissions, but no
CREATE ROUTINE privilege. Application traffic does not execute the schema upgrade.

Downgrading this migration is intentionally refused: removing a field used by persisted wishlist tasks can lose
work. To return to an old release, restore a verified matching backup instead of dropping the new schema objects.

`OutboxUpgradeMySqlTests` exercises a fresh install, legacy upgrade, partial repair, completed repair and repeated
updates. It retains an actual paid order, invoice PDF, password hash and encrypted outbox recipient, then writes
all three task kinds. Existing invoice, refund and wishlist dispatcher tests exercise delivery against that upgraded
schema. Tests accept only a local database ending in `_tests`.
