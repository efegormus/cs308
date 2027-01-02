# Siesta documentation

[Project overview](../README.md) · [Local development](local-development.md) · [Final demo](final-demo/setup.md) · [CI](ci.md) · [Tools](../scripts/README.md)

## Start with a task

| I want to… | Open |
| --- | --- |
| Run a fresh store or connect existing MySQL | [Setup and troubleshooting](local-development.md) · [React hosting](react-hosting.md) |
| Find demo accounts, seed products or refresh photos | [Demo data](demo-data.md) · [Catalog sync](demo-data.md#catalog-sync) · [Image credits](IMAGE-CREDITS.md) |
| Rehearse with isolated data | [Final demo setup](final-demo/setup.md) · [Smoke test](smoke-test.md) |
| Check the grading criteria | [Course requirements](project-requirements.md) · [Final demo checklist](final-demo/evidence.md) |
| Publish or restore the application | [Release state and backups](release-state.md) · [Data protection audit](security/final-data-audit.md) |
| Change the UI | [Frontend guide](../frontend/README.md) · [Design decisions](../DESIGN.md) · [Implementation notes](ui-design.md) |
| Submit a change | [Contribution workflow](../CONTRIBUTING.md) · [CI jobs](ci.md#jobs) |

## Feature contracts

| Area | Guides |
| --- | --- |
| Accounts | [Authentication, profiles and roles](authentication.md) · [Dashboards](api-contract-dashboards.md) |
| Storefront | [Catalog API](api-contract-catalog.md) · [Catalog integration](catalog-integration.md) · [Cart API](api-contract-cart.md) |
| Checkout | [Order lifecycle](order-lifecycle.md) · [Checkout and delivery](purchasing.md) · [Invoices and email](invoices.md) |
| After purchase | [Reviews and moderation](reviews.md) · [Returns and refunds](returns.md) |
| Product management | [Products, categories and stock](catalog-management.md) · [Delivery transitions](purchasing.md) |
| Sales | [Price calculation](pricing.md) · [Pricing and discount API](sales-pricing-api.md) · [Profit reports](profit-report-api.md) |
| Support | [Live chat, customer context and attachments](support-chat.md) |

## Database

The [database guide](database/README.md) explains upgrades and how to export SQL from the [EF migrations](../OnlineStore/Data/Migrations/). Use the [ER diagrams](database/er-diagrams.md) to trace relationships and the [data dictionary](database/data-dictionary.md) to check fields.

## Verification records

These reports describe specific runs. Check the commit and environment before relying on a result for another build.

- **Storefront** · [Catalog counts](verification/catalog-counts.md) · [Navigation](verification/catalog-navigation.md) · [Search and stock](verification/catalog-rules.md) · [Product fields](verification/product-fields.md)
- **Purchase and support** · [Reviews](verification/reviews.md) · [Wishlist, returns and reports](verification/wishlist-returns-report.md) · [Customer email](verification/customer-email.md) · [Live support](verification/live-support.md)
- **Concurrent activity** · [Transaction races](verification/concurrency.md) · [Load test](verification/load-test.md)
- **UI references** · [Design research and prototype](design/)
