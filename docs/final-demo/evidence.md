# Final demo checklist

Use the [isolated setup](setup.md) and [course requirements](../project-requirements.md). Each row describes a check to perform on the build you plan to present. Record the commit, environment, outcome and any failed step in the team's issue tracker. Keep personal data and private credentials out of screenshots.

| Requirement | Demonstrate | Verification |
| --- | --- | --- |
| 1–2 · Catalog | Browse electronics by category, open a product and add it to the cart. | [Catalog](../../scripts/verify_catalog_browser.py) |
| 3 · Inventory | Compare stock before and after checkout. Advance the delivery and follow the status in My orders. | [Purchasing](../../scripts/verify_purchasing_browser.py) |
| 4 · Guest checkout | Sign in with a guest cart, pay, display the invoice and compare the PDF with the attachment received. | [Email verification](../verification/customer-email.md) |
| 5 · Reviews | Show the delivery restriction, an immediate rating and a comment before and after moderation. | [Reviews](../verification/reviews.md) |
| 6 · Interface | Use a narrow screen and navigate with Tab and Enter. Check focus, contrast and page width. | [Responsive checks](../../scripts/verify_responsive_browser.py) |
| 7 · Search | Search descriptions, sort by price and popularity, find a sold-out item and verify that it cannot be added. | [Catalog rules](../verification/catalog-rules.md) |
| 8 · Management | Open the customer storefront and both manager panels in separate profiles. | [Admin](../../scripts/verify_admin_browser.py) |
| 9 · Product fields | Compare a manager-created product with its public detail page, including warranty and distributor. | [Product fields](../verification/product-fields.md) |
| 10 · Roles | Demonstrate the four roles and one denied request. | [Role checks](../../scripts/verify_roles_browser.py) |
| 11 · Sales | Set prices and discounts, check wishlist notifications, export date-filtered invoices and explain net revenue and profit. | [Invoices](../../scripts/verify_invoices_browser.py) · [Reports](../profit-report-api.md) |
| 12 · Products | Manage a category, product and stock. Show delivery details, invoices, status changes and comment moderation. | [Catalog management](../catalog-management.md) · [Delivery](../purchasing.md) |
| 13 · Support | Start guest and customer chats, claim them, exchange files and verify customer context and reconnect behavior. | [Live support](../verification/live-support.md) |
| 14 · Customer | Edit profile information, save a wishlist item and show that cancellation is limited to Processing. | [Profile](../../scripts/verify_profile_browser.py) · [Order lifecycle](../order-lifecycle.md) |
| 15 · Payment | Demonstrate a declined mock card and a successful payment without exposing real card data. | [Mock payments](../../OnlineStore.Tests/MockPaymentTests.cs) |
| 16 · Returns | Return part of a delivered order within 30 days of purchase after a discount ends. Verify receipt, paid-price refund, stock and email. | [Returns](../../scripts/verify_returns_browser.py) |
| 17 · Data protection | Explain password storage, card handling, authorization, private files and key management. | [Data audit](../security/final-data-audit.md) |
| 18 · Concurrent users | Explain what happens when two customers buy the last unit or two managers approve the same refund. | [Concurrency](../verification/concurrency.md) · [Load test](../verification/load-test.md) |

Use the [CI guide](../ci.md) to interpret the workflow for the tested commit. Browser CI uses a local mail catcher. Verify external inbox arrival separately if you plan to show it.

## Course submission checks

For the assessment period, verify at least five commits per member, 25 new unit test cases, five genuine bug reports and 30 backlog items for the team. Use Git history for commits and tests, and the issue tracker for bug reports and backlog counts. Each member should be ready to explain a contribution and show how it was tested.
