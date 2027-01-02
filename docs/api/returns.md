# Returns and refunds

Course requirement 16: a customer can return delivered products within 30 days of the purchase. The sales manager
evaluates the request; once the product is back and the request is approved, the price that was paid (discount
included) is refunded.

## Rules

- Only a paid order whose status is `Delivered` can be returned, and only the units that were delivered.
- The window is 30 days from the confirmed purchase (`Orders.PurchasedAt`, UTC). The last moment (exactly 30 days
  later) still counts. Delivery does not restart the clock, and an order without a purchase time is never given a
  window from its delivery date.
- A customer may return part of a line (for example 1 of 2 phones) and may send several requests for the same line,
  as long as the units in requests that were not rejected never exceed the delivered units. The units are reserved
  on the order line (`OrderItems.ReturnRequestedQuantity`) under a row lock, so two requests sent at the same time
  cannot over-return.
- The refund amount is `OrderItems.UnitPrice` (the paid unit price, after the discount at purchase time) times the
  quantity. The product's current price is never used.
- Nothing is refunded and no stock comes back when the request is created. That happens on the sales manager's
  approval (below).

The rules live in `OnlineStore/Returns/ReturnPolicy.cs` and are unit tested in `ReturnPolicyTests`.

## HTTP contract

All responses are private (`Cache-Control: no-store`). Unknown input properties are rejected. Mutations need the
`X-CSRF-TOKEN` header from `/api/auth/csrf`.

| Method and path | Role | Result |
| --- | --- | --- |
| `POST /api/customer/orders/{id}/returns` | Customer + CSRF | 201 with the new request. 404 for another customer's order or a product that is not in the order; 409 when the order is not delivered, the 30-day window ended or every delivered unit is already in a request; 400 for a quantity above what can still be returned |
| `GET /api/customer/returns?beforeId=` | Customer | The caller's own requests, newest first, 50 per page, with `nextBeforeId` |
| `GET /api/sales/returns?status=Requested&beforeId=` | SalesManager | The queue: every customer's requests, newest first, 50 per page. `status` is optional (`Requested`, `Received`, `Approved`, `Rejected`); any other value answers 400 |
| `POST /api/sales/returns/{id}/approve` | SalesManager + CSRF | Confirms the product is back and approves. 200 with `{ request, alreadyDecided, stockRestored, refunded }`; 404 for an unknown id; 409 if it was already rejected |
| `POST /api/sales/returns/{id}/reject` | SalesManager + CSRF | Body `{ "note": "optional, at most 500 characters" }`. Same answer shape; 409 if it was already approved |

Request body:

```json
{ "productId": 3, "quantity": 1, "reason": "Too small" }
```

`reason` is optional (at most 500 characters).

A request in every answer:

```json
{
  "id": 7, "orderId": 11, "productId": 3, "productName": "Phone", "customerName": "Ayşe Yılmaz",
  "quantity": 1, "unitPrice": 85.00, "listUnitPrice": 100.00, "discountRate": 0.15, "refundAmount": 85.00,
  "reason": "Too small", "status": "Requested", "purchasedAt": "2026-11-20T10:00:00Z",
  "requestedAt": "2026-11-27T10:00:00Z", "reviewedAt": null, "reviewNote": null, "refundedAt": null
}
```

`status` is `Requested`, `Approved` or `Rejected` (`Received` exists in the schema for a later two-step flow).

## Sales manager decisions

The order, the order line and the return request are locked in that order (the same order as checkout and
cancellation), so two managers, or a double click, can never approve twice. Repeating the same decision answers
`alreadyDecided: true` and changes nothing; the opposite decision answers 409.

Before those locks the approval share-locks the customer row (see
[verification/concurrency.md](../testing/concurrency.md)).

**Approve**, in one transaction:

- the request becomes `Approved` with `ReviewedByUserId`, `ReviewedAt` and `ReceivedAt` (approving confirms the
  product arrived back);
- the product's stock goes up by the returned quantity;
- `OrderItems.RefundedQuantity` goes up by the same quantity;
- a `Refunds` row with `Reason = 'Return'`, the paid amount and status `Completed` is stored. As with cancellations,
  the mock gateway has no refund call, so the refund is completed at once. `UX_Refunds_ReturnRequest` and the
  idempotency key (`return:{id}`) make a second refund for the same request impossible. The profit report already
  subtracts refunds from revenue;
- a `RefundApproved` notification is stored for the customer.

**Reject**: the request becomes `Rejected` with the optional note, the reserved units are released
(`ReturnRequestedQuantity` goes down) so the customer may ask again inside the window, and a `ReturnRejected`
notification is stored. Stock and payments do not change.

**Emails.** The refund email of an approval is stored in the email outbox (`EmailOutbox`, kind
`RefundNotice`, pointing to the refund) in the same transaction as the refund, so it cannot be lost after the commit.
`RefundNoticeDispatcher` sends it from the same background loop as the invoice emails, with the same lease, row lock,
back-off and failure codes: a temporary SMTP problem is retried later, a permanent one stops as `Failed`. A failure
never undoes the approval. The schema allows outbox rows only for invoices and refunds, so the rejection email (no
refund) is sent directly after the commit; a mail failure there is logged without the address. Both use the plain-text
sender chosen by `Email:Transport` (Local or SMTP), like the wishlist discount emails.

The admin panel has a **Returns** section (`/manage/returns`) for the sales manager: the waiting requests (or all of
them) with the customer, the product, the paid unit price and discount, the refund amount and the dates, and
**Approve** / **Reject** buttons. Reject asks for an optional note in a dialog.

**Approve** opens a receipt confirmation first, because the approve call itself records `ReceivedAt`,
restocks and refunds in one step. The dialog shows the customer and order, the product and quantity, and the exact
refund with how it was worked out (`quantity × paid unit price`, with the discount rate when there was one). **Approve
and refund** stays disabled until the manager ticks "I confirm the returned product has been physically received", and
while the request is on its way. Cancel, Escape, the close button and a backdrop click send nothing. The dialog only
calls the existing `POST /api/sales/returns/{id}/approve`; nothing is resent on its own:

- 409 (decided meanwhile), 404 (gone), 401 (session over) or 403: the dialog closes, a fixed message is shown (never the
  server's error body) and the queue is reloaded; a 401 also sends the manager to the login page.
- 400 (CSRF token out of date): the token is refreshed and the dialog stays open, so the manager can confirm again.

Because the endpoint is idempotent, a repeated or stale approval still restocks and refunds at most once. The pure
rules are in `frontend/src/lib/return-approval.js` (tests next to it); `scripts/verify_admin_browser.py` checks the
dialog in a browser against a mocked queue.

## Order history

`GET /api/customer/orders` adds three fields to every order:

- `returnDeadline`: `purchasedAt` + 30 days for a delivered order, otherwise `null`.
- `canReturn`: `true` while a delivered order is inside its window.
- `returnItems`: the delivered lines with `productId`, `name`, `unitPrice` (paid), `returnable` (units that can still
  be asked for), `pending` (in a request that waits for the sales manager) and `refunded`.

The **My orders** page shows a **Request a return** button while `canReturn` is true and some line has returnable
units. The form asks for the product, the quantity and an optional reason, and shows the refund amount. Pending and
refunded units are listed under the order.

**Return history** on the same page uses `GET /api/customer/returns`. It shows the signed-in customer's
requests, quantities and sales team notes. Approved refunds display their paid amount and date.
Rejected requests remain visible. Reopening the panel refreshes the list and older results use `beforeId`.

## Tests

- `ReturnPolicyTests`: the 30-day window, late delivery, quantities and the refund amount (no database).
- `ReturnRequestMySqlTests`: the API rules on real MySQL, including the discounted price, the 30-day limit, another
  customer's order and three requests at the same time. They need `ONLINESTORE_TEST_MYSQL` (see
  `docs/development/local-development.md`).
- `ReturnDecisionMySqlTests`: approve restores stock, refunds the paid (discounted) price once and queues one refund
  email that the dispatcher sends once; two approvals at the same time refund once; reject frees the units and emails
  directly; opposite decisions are 409; a timeout is retried later and an unexpected mail failure stops without
  undoing the approval.
- `OrderHistoryTests.List_DeliveredOrderShowsReturnableUnitsAndTheReturnDeadline`.
- `frontend/src/lib/return-request.test.js`: what the form offers, validation and the API client.
- `frontend/src/lib/sales-returns-api.test.js` and `admin-menu.test.js`: the queue client, decisions and the menu.
