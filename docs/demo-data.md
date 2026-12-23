# SCRUM-120 demo data

The development seed contains 129 products across 10 top-level departments and
10 subcategories. It includes sold-out stock, brands, images, typed specifications,
prices, costs, serial numbers, model names, warranty and distributor details.
The products are real retail models (Apple, Samsung, Google, Sony, Lenovo and others), several of
them in more than one colour; their names, model names, colours and specifications follow the
manufacturers. Prices and stock are sample values, and serial numbers, costs (about 70% of the
price), warranty and distributor details are demo data. Serial numbers are the store's own codes
(`SIESTA-<seed key>`), not manufacturer serial numbers.

A department lists its subcategories' products too, so a product sits in the most specific category that
fits it: every phone is in Smartphones (shown under Phones as well), the Android tablets are in Android
Tablets, and the Garmin Forerunner is in Smartwatches. Products that fit no subcategory (the iPads, the
fitness bands, the speakers, …) stay in the department itself.

Product pictures: every product has 4 to 7 square photos in
`frontend/public/assets/catalog/products/`, named `<seed key>-<n>.jpg`. `-1` is the cover
(`imageUrl`); the product's `images` list holds all of them in order, cover first. The seed
stores one `ProductImage` row per picture (`SortOrder` in that order, `IsPrimary` only for the
cover, `AltText` = the product name). The product card shows the cover with up to four
thumbnails, and the product page shows the cover with a thumbnail strip. Where each photo comes
from is in `docs/IMAGE-CREDITS.md` (manufacturer images, course project use only).
`scripts/test_seed_catalog.py` checks that each image exists, is a square JPEG and is not shared,
that covers are at most 150 KB, that every photo is listed in the credits file, and that each
description is written for its product.
The seed skips SKUs that already exist, so a database seeded earlier keeps its old products and
pictures. To bring such a database up to date without deleting anything, run

```sh
dotnet run --project OnlineStore --launch-profile http -- --sync-catalog --dry-run
dotnet run --project OnlineStore --launch-profile http -- --sync-catalog
```

The first command only lists the SKUs it would add, update and hide. The second adds the missing
products, updates the products whose SKU is in the seed in place (name, description, price, stock,
pictures and specifications; the ID stays, so orders, ratings and comments keep pointing at them, and
order items keep their own purchase-time name and price) and hides (`IsActive = false`) the old
`DEMO-` products that are no longer in the seed. No product is deleted; only the updated products' old
picture and specification rows are replaced. Prices and stock of all seeded products go back to the seed
values, so changes made by a sales or product manager are lost. Distributors that an older seed named
`Catalog distributor N` get their real name; names a manager entered stay (SCRUM-261). Back up the
database first.

## Initialize

Follow [local development](local-development.md) to configure a fresh MySQL database,
generate private encryption keys and apply EF migrations. Then run:

```sh
dotnet run --project OnlineStore --launch-profile http -- --seed-demo
```

This is the full fixture command; `--seed` installs only the catalog. Both refuse
non-Development environments. With the existing private native MySQL setup, use
`.local/db-redesign/venv/bin/python scripts/redesign_db.py seed` instead.

The full seed supplies:

- Five accounts: two Customers plus ProductManager, SalesManager and SupportAgent.
- Twelve orders: one Processing, one InTransit and ten Delivered, each with a
  confirmed simulated payment, delivery, invoice and email-outbox entry.
- One active 10% phone discount, a wishlist item, three ratings, two approved
  comments and two pending comments on delivered products.
- A sample partial refund and support conversation, preserving the schema's
  ownership constraints. These records do not implement the later management UIs.

Account names are `customer@onlinestore.invalid`, `reviewer@onlinestore.invalid`,
`productmanager@onlinestore.invalid`, `salesmanager@onlinestore.invalid` and
`supportagent@onlinestore.invalid`. Random passwords are generated once in the
ignored `.local/db-redesign/demo-accounts.json` file. Read that file locally for
demo login; do not paste its contents into Jira or commit it. Existing passwords
are never reset by reseeding. Keep the credential file and encryption keys with
the database backup. Upgrading an existing four-account credential file adds only
the missing reviewer password; existing passwords are retained. A malformed
credential file is rejected rather than silently replacing its passwords.

## Requirement 5 review demo (SCRUM-136)

On a fresh fixture, both customers have three delivered products:

| Customer | Product SKU | Initial rating | Initial comment |
| --- | --- | --- | --- |
| customer | PHONE-001 | 5 | Approved |
| customer | TABLET-001 | None | Pending |
| customer | AUDIO-002 | None | None: live rating/comment example |
| reviewer | PHONE-001 | 3 | Approved |
| reviewer | TABLET-001 | 4 | Pending |
| reviewer | LAPTOPS-002 | None | None: second live example |

PHONE-001 therefore starts with a 4.0/5 average from two ratings. TABLET-001 has
4.0/5 from one rating even while its comments await approval. No pending text
should appear to other customers. After SCRUM-80/137 are integrated, log in as
customer and review AUDIO-002 from order DEMO-RATE-LIVE-001. Repeat with reviewer
and LAPTOPS-002 (DEMO-REVIEWER-LIVE-001). Show immediate rating visibility and the
author's pending state, then use the ProductManager moderation feature
(SCRUM-81/141) to approve a comment before showing it publicly.

These fixtures provide real confirmed purchases and completed deliveries through
the existing checkout/fulfillment services. They do not bypass eligibility checks
or implement the separate review/moderation screens. Product IDs are generated
by the target database; use the SKU/order marker to find the current ID.

Reseeding never resets a review submitted during a demo or a moderator's decision.
To rehearse the same empty-review example again, use a disposable fresh database
or restore a private backup. Do not delete reviews from a shared demo database
just to make the form empty.

## Repeat runs and upgrading the old seed

Products are matched by SKU; existing prices and inventory are retained. Named
demo categories are reused and their hierarchy is reconciled. On an existing
25-product database the now-unused legacy Electronics category is retained to
avoid deleting existing data, so there can be 21 category rows instead of the
fresh database's 20. Existing products remain in their original departments;
new products populate the subcategories. Orders are matched by stable DEMO order
numbers and other fixtures by their ownership keys, so a second completed run
does not duplicate purchases, comments, refunds or stock changes.

The phone discount ends 30 days after initial creation; reseeding deliberately
does not rewrite existing campaigns. For a later demo use a newly initialized
disposable database or manage that campaign explicitly.

## Verification

`DemoSeedMySqlTests` runs the full seed twice on the guarded local `_tests`
database, with temporary private credentials and invoice storage. It checks
department counts, 129 products, all four roles, two customers with several
delivered products and unreviewed lines, exact initial rating averages and
moderation states. The second run preserves passwords, edited stock, a customer's
new review and a moderator's changed decision. `DemoAccountCredentialsTests`
covers creation, upgrades, repeat runs, corrupt files and private Unix permissions.
`MySqlIntegrationTests` verifies catalog idempotence and schema constraints;
`SeedDataLoaderTests` also covers promotion of legacy departments to top level.

```sh
# Set ONLINESTORE_TEST_MYSQL using your local secret configuration first.
dotnet test cs308.sln
```

The CI MySQL job already sets the disposable connection and runs these tests.
Without the variable, MySQL tests are skipped; a unit-only pass is not database
verification. Review APIs/screens remain SCRUM-80/81/137/141; fixtures alone do not
implement those features.

## Sprint 4 role-screen extension (SCRUM-177)

The full seed now adds four purchases to the original eight, retaining all older
fixtures: three reporting orders (`DEMO-REPORT-21D`, `-14D`, `-7D`) and one delivered
`DEMO-RETURN-PENDING-001` order with a Requested return. The new dates are relative
to the preceding UTC day, with fixed hours, so no purchase is in the future and
invoice/revenue views have several dates. The Requested return starts within
30 days of its confirmed purchase, has no receipt/approval/refund yet, and leaves
inventory unchanged until actual processing. The old approved return stays intact.

A second support conversation, with stable public ID ending `000177`, waits for
an agent and contains a customer message. The existing active conversation and
PDF attachment are retained. Attachment download/UI depends on SCRUM-166; this
seed does not implement that feature. Two campaigns cover the phone and tablet,
and the second customer has wishlist entries for both. Sold-out products and all
required product fields remain in the original catalog.

Named markers make repeat runs idempotent: existing purchase dates and paid prices,
passwords, review/return decisions, agent assignments and stock edits are retained.
Temporary fixture checkout carts preserve the demo customer's existing draft.
The new purchases are backdated only when first created through the checkout,
delivery and invoice services with an isolated fixture clock. Existing issued
invoices and payment snapshots are never rewritten. As with the original 30-day
campaign, time-sensitive examples age naturally; reseeding does not falsify history.

For a clean rehearsal with the documented private native MySQL setup, use this
single **destructive local reset** command only when you intend to replace the demo:

```sh
.local/db-redesign/venv/bin/python scripts/redesign_db.py reset --reset-local
```

It backs up the local `onlinestore` database, private account/key files and invoices,
then recreates that local database, migrates and runs `--seed-demo`. For an additive
upgrade use the same helper's `seed` command instead. Keep the backup private.
The five role/customer credentials remain in ignored
`.local/db-redesign/demo-accounts.json`; never put their passwords in a PR.
Every machine uses the same SKU/order markers, scenarios and relative UTC dates;
passwords remain independently generated per machine for security.


## SCRUM-212: restore a clean rehearsal

After a rehearsal, an additive `--seed-demo` does **not** move Delivered orders
back to Processing/InTransit, remove manager-created products/categories or
rewrite existing invoice dates. This is deliberate preservation of real changes.
To restore the repeatable fixture on the configured private native MySQL setup,
stop the app, then run this one command from the repository root:

```sh
.local/db-redesign/venv/bin/python scripts/redesign_db.py reset --reset-local
```

The helper first backs up the database, account/key files and invoice documents,
then recreates only local `onlinestore`, migrates and seeds. Check the backup
path it prints. This replaces rehearsal purchases, manual “test category” / “Test
Telefon” rows and role decisions with the committed fixtures. It must only be
used when you intend to discard that local demo state; it is not a production
upgrade. For a fresh Compose checkout use the init/database/migrate/seed-demo
sequence in [local development](local-development.md); no private native helper
configuration is needed there.

A fresh seed contains exactly 129 real products, 20 categories and 12 orders.
The main demo customer has `DEMO-PROCESSING-001` and `DEMO-INTRANSIT-001` ready
for cancellation and delivery demonstrations, plus delivered review/return
examples. Reporting orders are created first (21/14/7 days before the preceding
UTC day), followed by delivered review/return purchases and finally the open
orders. Purchase dates increase with generated IDs, with fixed minute offsets
within each day. Both customers' review eligibility, sold-out products and the
waiting support chat remain present.

Run `--seed-demo` again to verify idempotence: no duplicate orders or products,
no password rotation and no reversal of a completed rehearsal. All machines use
the same scenario markers, quantities, statuses and relative UTC dates; private
passwords and generated database IDs need not match an upgraded database.
