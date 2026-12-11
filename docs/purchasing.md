> SCRUM-119 update: checkout now fills the redesigned totals/snapshots/counters and
> stores declined attempts without an order. Only card brand/last four are retained;
> PAN/CVV/expiry are discarded. The current schema is documented in
> [the implementation notes](db-redesign/migration-notes.md).

# Checkout and delivery integration (SCRUM-72 / SCRUM-79)

The checkout, confirmation and ProductManager delivery pages are `/checkout`,
`/order-confirmation?orderId=123` and `/deliveries`. They use the existing
same-origin cookie session, role policies, CSRF header and storefront styling.
Money is TRY. Apply the normal migration chain before running the application.

## HTTP contract

All responses are private (`Cache-Control: no-store`). Customer identity comes
from the authenticated session. Unknown input properties are rejected. Mutations
require `X-CSRF-TOKEN` obtained from `/api/auth/csrf` for the current identity.

| Method and path | Role | Result |
| --- | --- | --- |
| `GET /api/customer/checkout` | Customer | Open cart, original profile/address, items, server-calculated prices, total, `quoteToken` |
| `POST /api/customer/checkout` | Customer | 201 purchase receipt; 200 when replaying a completed attempt |
| `GET /api/customer/checkout/attempts/{UUID}` | Customer | Recover the owner's completed attempt after a lost response; 404 otherwise |
| `GET /api/customer/orders/{id}` | Customer | Owner-only order snapshot and current payment/fulfillment; 404 for another owner |
| `POST /api/customer/orders/{id}/cancel` | Customer + CSRF | Owner cancels an order that is still Processing (SCRUM-157); stock goes back in the same transaction; 404 for another owner, 409 once the order is InTransit or Delivered; repeating it answers `alreadyCancelled: true` and changes nothing |
| `POST /api/customer/orders/{id}/returns` | Customer + CSRF | Return request for delivered units within 30 days of the purchase (SCRUM-89); see [returns.md](returns.md) |
| `GET /api/product-management/deliveries?afterId=0` | ProductManager | Up to 50 deliveries, snapshot lines/totals/address and `nextAfterId` |
| `POST /api/product-management/deliveries/{id}/status` | ProductManager | Guarded transition and refreshed version/view |

Checkout input:

```json
{
  "cartId": 123,
  "idempotencyKey": "00000000-0000-0000-0000-000000000000",
  "quoteToken": "<64-character token from the latest checkout GET>",
  "payment": {
    "number": "4242424242424242",
    "expiryMonth": 12,
    "expiryYear": 2030,
    "securityCode": "123"
  }
}
```

`quoteToken` detects changed cart quantities, paid prices/discounts, product names
or customer details. It is not a trusted total or an authorization credential.
The server always reads current cart ownership, product prices and inventory.
Overlapping active discounts use the highest single rate, without stacking;
paid prices round to two decimals away from zero. Explicit product cost wins,
otherwise the line snapshots 50% of its actual paid price. A stale quote is 409
and requires another review, not an automatic payment retry.

Missing/invalid inputs return 400; a mock decline returns 402; missing ownership
returns 404; invalid stock/state/profile/quote returns 409. Database unavailability
returns a generic 503 without SQL or credentials. Anonymous/incorrect roles use
the existing 401/403 responses.

## Transaction and retry rules

1. Begin a MySQL ReadCommitted transaction and lock the customer row.
2. Look up the owner-scoped, SHA-256-hashed UUID in Payments. A completed attempt
   returns its existing order, even if the profile/prices later change. Reusing
   that key with a different cart is a conflict.
3. Lock the owned Open cart, its lines and product rows in ascending product ID
   order. Reject empty, unavailable or over-stock carts without deleting selections.
4. Recalculate the quote and call `ICheckoutPaymentGateway` with the authoritative
   amount. The supplied gateway is a deterministic **mock**, with no bank call.
5. Conditionally decrement stock (`StockQuantity >= quantity`), snapshot order,
   customer/address, paid prices, costs and payment, create one whole-order
   delivery, mark the cart CheckedOut and remove its purchased lines.
6. Save and commit once. Any failure rolls back every write. A unique nullable
   `Orders.SourceCartId` prevents a second purchase of the same cart with a new key.

`LinkCheckoutToSourceCart` adds only the nullable source-cart FK and unique index;
existing orders remain valid with null. Purchased source carts are retained and
cannot be deleted while referenced by order history. Rollback removes this link;
do not downgrade a database with new purchases without a backup/reconciliation.

Concurrent requests for the same identity serialize before payment. Competing
customers lock stock rows, so the final unit has one winner. The mock reference
is deterministic for the attempt. It contains no card data. Request DTOs, card
number and security code must never be logged/persisted/echoed. The UI clears
number/code after every attempt, retaining only cart ID, quote hash and UUID in
sessionStorage. Network/timeout/503 retries keep the same UUID; a page reload
first checks the attempt recovery endpoint. Storage-disabled browsers retain the
key for the lifetime of the page; the checked-out cart still cannot be bought twice.

Test card `4242424242424242` succeeds; `4000000000000002` declines. Use a future
expiry and a 3/4-digit numeric security code. The gateway validates bounded numeric
input and checksum; it does not contact a bank. SCRUM-73 can replace the scoped
`ICheckoutPaymentGateway` registration. A real charging provider would require a
separate durable reservation/payment recovery design, not a network charge inside
this local transaction.

## Fulfillment rules

The delivery API accepts `{ "status": "InTransit", "version": "<current version>" }`
then `Delivered` with the refreshed version. It locks the order before its delivery
and updates both in the same transaction through `Order.TransitionTo`. A stale
version, skipped/reversed transition, unpaid order, cancelled/delivered terminal
state or inconsistent legacy shipment is rejected. There is no endpoint that merely
sets cancellation without reversing payment/inventory; cancellation remains its
separate feature.

The MVP creates a single full-order shipment. Legacy split shipments, missing
snapshots or mismatched shipment lines require reconciliation and show no action
buttons. Delivery IDs, customer/product IDs, quantities, original paid totals,
address and completion state come from purchase/delivery snapshots. Updating the
profile or current product cannot rewrite these values. Customer receipt reads
show the same order status immediately after the manager changes it.

## Integration responsibilities

- **SCRUM-49/69/70/100:** populate the existing customer-owned Open cart. Guest
  selections must be merged on login before navigating to checkout. Checkout
  does not invent/claim a guest cart. Cart mutation/merge writers must lock the
  parent cart before changing lines and require `State == Open`. When also locking
  the customer, lock customer first, then cart, matching checkout. Retain selections
  and explicitly report stock conflicts. Multiple Open carts produce a clear
  merge-required conflict rather than silently discarding one.
- **SCRUM-73:** reuse/replace the gateway seam and mock form; never supply a
  browser-controlled paid flag or introduce a second order finalization path.
- **SCRUM-74:** invoice PDFs are implemented, see [invoices](invoices.md). Checkout
  commits the purchase first and then issues the invoice; a failed generation leaves
  `invoiceStatus: Pending` and the next order read or download retries it. The
  response never returns the protected storage key. Generation retries never re-run
  checkout or decrement stock again.
- **SCRUM-75:** after commit, enqueue one invoice email using the purchase-time email snapshot.
  Queue failures never fail the purchase response; the worker reconciles missing rows.
  Durable leases and capped transient retries operate only on email delivery, never checkout/payment.
  Permanent/configuration failures stop for manual intervention. Existing emailed invoices are skipped;
  a poison historical record cannot block dispatch of valid pending deliveries.
  See [invoice email configuration and lifecycle](invoices.md#invoice-email-delivery-scrum-75).
- **SCRUM-76 (order history):** `GET /api/customer/orders` lists the signed-in customer's
  paid orders, newest first, 20 per page: `{ "orders": [ { orderId, status, paymentStatus,
  purchasedAt, deliveredAt, itemCount, total, invoiceStatus, invoiceUrl } ], "nextBeforeId": 12 }`.
  Send `?beforeId=<nextBeforeId>` for the next older page; `nextBeforeId` is `null` on the last
  page. `status` is Processing, InTransit, Delivered or Cancelled. Only the caller's own orders are
  read, and unpaid attempts are not listed. Details and the invoice use the owner-only
  `GET /api/customer/orders/{id}` response above, so the detail route is not registered twice.
  The React page is `/orders` ("My orders" in the header for customers).

## Verification

`PurchasingMySqlTests` runs only on a disposable local `*_tests` MySQL database,
using the existing fixture and CI MySQL job. It covers authoritative discounted
prices/costs, historical snapshots, decline/stale-quote rollback, injected save
failure after stock updates, ownership/key rebinding, simultaneous duplicate
requests and competing last-unit checkouts. Real cookie/CSRF HTTP tests verify
role isolation, unknown-price/owner/paid-field rejection and owner-only recovery.
Delivery tests verify ordered transitions, stale versions, unpaid rejection and
receipt visibility. `MockPaymentTests` checks bounded input and safe mock results.

The UI was also exercised in Chrome against real MySQL with isolated temporary
accounts/cart/product: login return URL, mobile checkout/confirmation, literal
HTML-like snapshot text, decline without stock loss, successful purchase, manager
shipping/delivery reflected in the owner receipt, and recovery after deliberately
losing the successful POST response. Temporary fixture rows were removed afterwards.

The React pages and ASP.NET hosting are documented in [react-hosting.md](react-hosting.md).

## Customer cancellation (SCRUM-157)

`POST /api/customer/orders/{id}/cancel` (no body, `X-CSRF-TOKEN` header) answers
`{ orderId, status: "Cancelled", cancelledAt, alreadyCancelled, itemsRestored, refunded }`.

- Only the owner can cancel: another customer's order id answers 404, the same as an unknown id.
- Only a paid order that is still `Processing` can be cancelled. `InTransit` and `Delivered` orders answer 409
  and keep their stock; an unpaid attempt answers 409.
- In one transaction the order becomes `Cancelled` (with `CancelledAt`), its shipment becomes `Cancelled` so the
  product manager can no longer ship it, and each line's quantity is added back to the product's stock.
- Requests are serialized by the order row lock. A repeated or simultaneous request finds the order already
  `Cancelled`, answers 200 with `alreadyCancelled: true` and restores nothing, so stock is never restored twice.
- The refund is recorded in the same transaction as a `Completed` `Refunds` row with reason `Cancellation`, for the
  full payment amount (the database allows one cancellation refund per order). The mock payment gateway has no refund
  call, so no money really moves. The order's `paymentStatus` becomes `Refunded` (SCRUM-209), so the order card, the
  order page and `GET /api/customer/orders` agree with the dialog that says the payment is refunded. The `Payments` row stays
  `Confirmed`: the profit report (SCRUM-152) counts revenue as confirmed payments minus completed refunds, so a cancelled
  order drops out of revenue and cost. A `Refunded` order stays in the history and keeps its invoice. Orders cancelled before
  this change keep `Confirmed`. To fix a local database once, run (the MySQL container reads its root password from a mounted secret):

  ```
  docker exec -it cs308-mysql-1 sh
  mysql -uroot -p"$(cat /run/secrets/mysql-root-password)" onlinestore
  UPDATE Orders SET PaymentStatus='Refunded' WHERE Status='Cancelled' AND PaymentStatus='Confirmed';
  ```


Delivery list/transition responses include `customerName` from the order's
purchase-time name snapshot. Management screens show this name above the labelled
customer ID so repeated IDs are recognizable as the same buyer. Existing fixture
address placeholders are presented as their location only; real shipping
addresses and stored order/delivery snapshots are not rewritten. Fresh seed
accounts use district/city examples without a “Demo address” label.

Customer invoice viewing: `/api/customer/orders/{id}/invoice?inline=true` opens the PDF in the browser; the same endpoint without `inline=true` downloads it. Both require the owning customer and return private, non-cacheable responses. The order confirmation page shows the invoice summary and offers separate viewing and download actions.
