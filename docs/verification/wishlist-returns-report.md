# Wishlist discounts, partial returns and refund-aware reports (SCRUM-234)

Requirements 11, 14, 16 and 18. `scripts/verify_returns_browser.py` runs in the CI job `Browser end-to-end`, after the
purchasing and admin checks, against the isolated MySQL and the Mailpit inbox of that job. It registers its own accounts
(customer, a second customer, SalesManager and ProductManager through the operator command) and buys real seeded stock,
so it must never be pointed at the demonstration database.

```sh
python3 scripts/verify_returns_browser.py --url http://127.0.0.1:5200 \
  --operator-assembly /path/to/published/OnlineStore.dll --smtp-api-url http://127.0.0.1:8025 \
  --mysql-container <throwaway-container>
```

## What one run checks

| Step | Checked |
| --- | --- |
| Wishlist and discount | The customer adds a product to the wishlist, the SalesManager creates a 20% discount, and the catalog, the cart and the checkout quote show the same discounted price with the list price kept. Exactly one email reaches the wishlist owner and none reaches a customer without the product. |
| Delivered order | The customer buys two units at the discounted price; the ProductManager moves the delivery to InTransit and Delivered. Another customer gets 404 for the order and for a return on it; the customer gets 403 on the sales and delivery APIs and the SalesManager gets 403 on the delivery API. |
| Partial return | Asking for more than was bought is refused (400). One unit is accepted; the request shows the paid unit price and the list price, and stock does not move yet. The orders page says the return was requested. |
| Decision | The SalesManager opens Approve in `/manage/returns` (SCRUM-239): the receipt confirmation names the product, **Approve and refund** is disabled until the box "I confirm the returned product has been physically received" is ticked, and Cancel restocks nothing. After the confirmation stock goes up by one and the order page shows the refund. A second approval answers `alreadyDecided`, a reject after the approval is 409, and stock does not move again. |
| Refund email | One email arrives, states the discounted amount that was paid, and stays one after the next dispatcher cycle. |
| Cancellation | A Processing order is cancelled and restocked; an InTransit order cannot be cancelled (409). |
| Report | Revenue grows by exactly the net amount (two units minus the refunded unit, plus the kept order; the cancelled order nets to zero), profit equals revenue minus cost, and reading the report again changes nothing. |
| Product cost (SCRUM-249) | The ProductManager adds one product with a cost and one without on the Catalog screen; a negative, too large or three-decimal cost is not sent, and the edit form has no cost. After buying the product, no customer-facing answer or page carries the cost. |
| Report for any two dates (SCRUM-249) | Own payments and refunds are moved with SQL to four UTC days of an old, empty year, to the first and last microsecond, with one sale just outside each end. Sale, discount, 50% default, entered cost, cancellation and a partial refund after the discount: the API, cards, legend, tooltip and table equal numbers worked out by hand, in a browser ten hours behind UTC. One day, an empty range, 366 days, bad dates, a failed request, and keyboard use at 375 and 1280px. |

## Covered elsewhere (not repeated in the browser)

- A transient SMTP failure followed by a successful retry of the wishlist email: `WishlistDiscountSmtpTests` (the first
  mail is refused with 451, the retry is accepted) and `WishlistDiscountMySqlTests`. The CI Mailpit inbox always accepts mail,
  so the browser run cannot make it fail.
- The 30-day return window, partial quantities and concurrent requests: `ReturnPolicyTests`, `ReturnRequestMySqlTests`.
  A purchase older than 30 days cannot be created through the HTTP API, so an expired return is not part of the browser run.
- Pending and failed refunds, and older orders without a cost snapshot: `ProfitReportServiceTests`.
- Roles and date limits of the report API: `DashboardApiTests`.

## Not covered yet

- The ProductManager delivery row linking to the matching invoice: SCRUM-232 (pull request 163) is not merged. The step is
  added to the script when it is.
