# Database design decisions

[Schema](README.md) · [ER diagrams](er-diagrams.md) · [Column definitions](data-dictionary.md)

## Identity and access

- A single user record carries one of four roles. The API checks both role and ownership for private data. Numeric IDs remain in API routes. Public UUIDs and invoice numbers have separate purposes.
- The application stores salted password hashes. Email, tax ID and address values use application-level encryption. Email lookups use a separate blind index. [Keys](local-setup.md) stay outside Git and MySQL.
- Mock payment attempts store the card brand and last four digits. Full card numbers, expiry dates and security codes are transient inputs.

## Catalog and stock

Each sellable model or variant has its own product row, price and stock. Categories form a tree through `ParentId`.
A product can belong to a department or a subcategory. Brands, distributors, photos and typed specifications have their own records.
A catalog serial number describes the product listing. Individual physical units are tracked by quantity.

[Search](../api/catalog.md) uses substring matching so short model names work. The schema contains a FULLTEXT index, but the current search endpoint uses substring matching.

## Purchases and returns

- Prices and costs use fixed-point decimals in TRY. Timestamps use UTC. Order lines preserve purchase-time values so later edits do not change invoices, profits or refunds.
- [Payment and fulfillment](../architecture/order-lifecycle.md) have separate states. A failed payment attempt can exist without a paid order. Delivery lines reference the corresponding order lines.
- [Reviews](../api/reviews.md) require delivery. Ratings use a 1–5 scale. A pending comment does not hide a rating.
- [Returns](../api/returns.md) require delivery within the 30-day eligibility window measured from purchase. Approval restores the accepted quantity and refunds the price actually paid.
- [Email delivery](../api/invoices.md) uses outbox records. Invoice mail, refund notices and wishlist discounts have distinct references and retry state.

## Support and consistency

[Support chat](../api/support-chat.md) uses SignalR for live messages. The database stores conversations, claims, messages and attachment metadata. Files use protected storage.
The migration SQL also enforces composite ownership constraints that cannot all be expressed as nullable alternate keys in EF. See [application mappings](migration-notes.md) and [concurrency checks](../testing/concurrency.md).
