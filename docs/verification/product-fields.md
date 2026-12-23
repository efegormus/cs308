# Required product fields: from the manager's form to the customer page

SCRUM-261, 23 December 2026 (requirements 9 and 12). It replaces the SCRUM-142 note of 26 November 2026, which was
written when the seed had 55 products; it has 129 now.

## Field mapping

The ProductManager creates and edits products on `/manage/catalog` (`POST` and `PUT /api/product-management/products`).
Customers read `GET /api/products/{id}` on the page `/product?id={id}`.

| Field | Manager form | Database column | Public API field | Customer page |
| --- | --- | --- | --- | --- |
| ID | none, generated | `Products.Id` | `id` | Technical details, Product ID |
| Name | Name | `Products.Name` | `name` | Page heading |
| Model | Model | `Products.Model` | `model` | At a glance; Technical details |
| Serial number | Serial number | `Products.SerialNumber` | `serialNumber` | Technical details |
| Description | Description | `Products.Description` | `description` | Under the heading |
| Stock | Stock quantity when creating; later the Stock screen | `Products.StockQuantity` | `stockQuantity`, `inStock` | Stock line; At a glance, Availability |
| Price | Price (TRY) | `Products.Price` | `price`, `listPrice`, `discountRate` | Price |
| Warranty status | Warranty | `Products.WarrantyStatus` | `warrantyStatus` | At a glance; Technical details |
| Distributor information | Distributor; Distributor contact | `Distributors.Name`, `Distributors.ContactInfo` | `distributorInformation` | Technical details, Distributor |

* `distributorInformation` is `Name · contact`, or the name alone when both are the same text.
* A product with price 0 is hidden from customers until the sales manager prices it (SCRUM-224).
* The SKU is required on the form but is internal: the public API does not return it.

## What SCRUM-261 changed

* Customers saw only the distributor's contact text, never the name the manager typed. They now see both.
* The seed named distributors `Catalog distributor N`. It now stores the real name. `--sync-catalog` renames such rows in
  an existing database and leaves every name a manager entered.
* Seeded serial numbers started with `DEMO-SERIAL-`. They are now the store's own codes (`SIESTA-<seed key>`), not
  manufacturer serial numbers.

An existing database keeps the old values until `--sync-catalog` runs. **That command also resets the price and stock of
every seeded product to the seed file.** Back up first (docs/demo-data.md).

## Sample for the rehearsal

A made-up product, as the browser check edits it:

| Field | Typed by the ProductManager | Shown to a guest |
| --- | --- | --- |
| ID | | the generated ID |
| Name | Field check phone v2 | Field check phone v2 |
| Model | FC-200 | FC-200 |
| Serial number | SN-SAMPLE-B | SN-SAMPLE-B |
| Description | Second description of the field check phone. | the same text |
| Stock | 7 when it was created | 7 in stock |
| Price | 2349.50 | ₺2.349,50 |
| Warranty | 36 months | 36 months |
| Distributor | Edited Distribution; second@example.com | Edited Distribution · second@example.com |

## Tests

| Test | What it proves |
| --- | --- |
| `scripts/verify_product_fields_browser.py` | Refused inputs (form and API), create, edit, reload, and all nine fields as a guest. In the `Browser end-to-end` job. |
| `RequiredProductFieldsTests` | All nine fields are in the public answer, with and without a discount; the distributor label |
| `CatalogManagementMySqlTests` | The same values over HTTP on MySQL |
| `SeedDataLoaderTests` | Old database, sync, correct distributor; a second sync renames nothing |
| `scripts/test_seed_catalog.py` | Every seeded field is filled, serials are unique, no value says "demo" |
| `product-detail.test.js`, `catalog-management.test.js` | Page rows and form validation |
