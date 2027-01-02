# Siesta documentation

[Project overview](../README.md) · [Local development](development/local-development.md) · [Final demo](final-demo/setup.md) · [CI](testing/ci.md) · [Tools](../scripts/README.md)

## Start with a task

| I want to… | Open |
| --- | --- |
| Run a fresh store or connect existing MySQL | [Setup and troubleshooting](development/local-development.md) · [React hosting](development/react-hosting.md) |
| Find demo accounts, seed products or refresh photos | [Demo data](development/demo-data.md) · [Catalog sync](development/demo-data.md#catalog-sync) · [Image credits](IMAGE-CREDITS.md) |
| Rehearse with isolated data | [Final demo setup](final-demo/setup.md) · [Smoke test](testing/smoke-test.md) |
| Check the grading criteria | [Course requirements](final-demo/requirements.md) · [Final demo checklist](final-demo/evidence.md) |
| Publish or restore the application | [Release state and backups](development/release-state.md) · [Data protection audit](security/final-data-audit.md) |
| Change the UI | [Frontend guide](../frontend/README.md) · [Design decisions](../DESIGN.md) · [Implementation notes](design/README.md) |
| Submit a change | [Contribution workflow](../CONTRIBUTING.md) · [CI jobs](testing/ci.md#jobs) |

## Feature contracts

| Area | Guides |
| --- | --- |
| Accounts | [Authentication, profiles and roles](api/authentication.md) · [Dashboards](api/dashboards.md) |
| Storefront | [Catalog API](api/catalog.md) · [Catalog integration](testing/catalog-integration.md) · [Cart API](api/cart.md) |
| Checkout | [Order lifecycle](architecture/order-lifecycle.md) · [Checkout and delivery](api/purchasing.md) · [Invoices and email](api/invoices.md) |
| After purchase | [Reviews and moderation](api/reviews.md) · [Returns and refunds](api/returns.md) |
| Product management | [Products, categories and stock](api/catalog-management.md) · [Delivery transitions](api/purchasing.md) |
| Sales | [Price calculation](api/pricing.md) · [Pricing and discount API](api/sales-pricing.md) · [Profit reports](api/profit-report.md) |
| Support | [Live chat, customer context and attachments](api/support-chat.md) |

## Database

The [database guide](database/README.md) explains upgrades and how to export SQL from the [EF migrations](../OnlineStore/Data/Migrations/). Use the [ER diagrams](database/er-diagrams.md) to trace relationships and the [data dictionary](database/data-dictionary.md) to check fields.

## Verification records

These reports describe specific runs. Check the commit and environment before relying on a result for another build.

- **Storefront** · [Catalog counts](testing/catalog-counts.md) · [Navigation](testing/catalog-navigation.md) · [Search and stock](testing/catalog-rules.md) · [Product fields](testing/product-fields.md)
- **Purchase and support** · [Reviews](testing/reviews.md) · [Wishlist, returns and reports](testing/wishlist-returns-report.md) · [Customer email](testing/customer-email.md) · [Live support](testing/live-support.md)
- **Concurrent activity** · [Transaction races](testing/concurrency.md) · [Load test](testing/load-test.md)
- **UI references** · [Design research](design/reference-hp-DESIGN.md) · [Earlier prototype](design/home-coverflow-prototype.html)
