# Sales manager pricing and discount API (SCRUM-155)

Requirement 11: the sales manager sets product prices and discounts. When a discount
is created for a list of products, the new price takes effect on its own.

All routes live under `/api/sales`, so only the `SalesManager` role reaches them
(`RolePolicies.MapSalesManagerApi`). The service checks the role again, and writes
need the CSRF header like every other write in the project. Errors are
`ProblemDetails` (400 invalid input, 401 log in again, 403 wrong role, 404 unknown id).

## How the price changes

`Product.Price` is the **list price**. A discount never edits it. A campaign is a
`Discounts` row plus `DiscountProducts` links, and every shopping read and checkout
already calculate the price payable through `ProductPricing` ([pricing.md](pricing.md)):

- a campaign applies while it is not cancelled, `StartsAt <= now` and `EndsAt > now` (UTC);
- overlapping campaigns never stack: the highest single rate wins;
- past orders keep their paid-price and discount snapshots, so editing a price or
  cancelling a campaign never changes history.

So "set the new price" means creating the campaign. Nothing needs a migration.

## Routes

| Route | Purpose |
|---|---|
| `GET /api/sales/products?afterId=` | Products with list price, price payable now and active rate. 50 per page, `nextAfterId` is the cursor. |
| `PUT /api/sales/products/{id}/price` | Body `{ "price": 149.90 }`. Changes the list price (above 0, at most 9999999.99, 2 decimals). Returns the product row. |
| `GET /api/sales/discounts?beforeId=` | Campaigns, newest first, 50 per page, `nextBeforeId` is the cursor. |
| `POST /api/sales/discounts` | Creates a campaign, `201` with the campaign. |
| `POST /api/sales/discounts/{id}/cancel` | Cancels a campaign. Idempotent. |

### Create a discount

```json
{
  "name": "Black Friday",
  "rate": 0.2,
  "startsAt": "2026-11-27T00:00:00Z",
  "endsAt": "2026-11-30T23:59:59Z",
  "productIds": [3, 7, 12]
}
```

- `name`: 1 to 100 characters, trimmed.
- `rate`: above 0 and below 1, at most 4 decimals. `0.2` means 20% off.
- `startsAt`: optional, defaults to now. A future value schedules the campaign.
- `endsAt`: required, after `startsAt` and in the future.
- `productIds`: 1 to 200 distinct ids of existing, **active** products. If any id is
  unknown or inactive the whole request is rejected and nothing is stored.

The response has `status`: `Scheduled`, `Active`, `Expired` or `Cancelled`, computed
from the clock and `CancelledAt`.

### Cancel a discount

Sets `CancelledAt`, so the list price applies again at once. A campaign that already
ended stays `Expired` and is returned unchanged; cancelling twice returns the first
cancellation time.

## Not in this task

- The React screen is SCRUM-156; SCRUM-172 split it into Pricing (prices and creating a discount) and
  Discounts (the cards, the history and cancelling).
- Notifying wishlist users about a discount is SCRUM-85. It will hook into
  `PricingService.CreateDiscountAsync` using the existing `WishlistDiscount` notification kind.
- Revenue, cost and profit reporting is SCRUM-152.

## Tests

`PricingServiceTests` (in-memory database) covers request validation, the role guard,
the product list and paging, list price changes, creating, scheduling, cancelling and
listing campaigns, overlapping rates and the status calculation.

## Products without a price stay hidden (SCRUM-83)

A new product has a list price of 0 until the sales manager sets one. A product with `Price = 0` is
not sold or shown:

- `ProductPricing.Query` leaves it out by default, so product lists and detail, the legacy catalog,
  wishlist reads and the customer dashboard never return it.
- Adding it to the cart or the wishlist is refused (404, as for an unknown product). A cart line that
  already holds one is reported as unavailable (409), and checkout rejects it.
- Only the sales manager's `GET /api/sales/products` asks for `includeUnpriced`, so the screen can list
  the products that still need a price. Those rows have `listPrice` 0.
- `PUT /api/sales/products/{id}/price` (price above 0) makes the product visible at once.

## Wishlist discount notifications (SCRUM-85)

When `POST /api/sales/discounts` creates a campaign, `WishlistDiscountNotifier` looks up the active
customers who have a discounted product on their wishlist.

- Each (customer, product) pair gets one `Notification` of kind `WishlistDiscount` with the discount id.
- Each customer gets one email that lists their discounted products (at most 10 names, then "and N more").
- `DeduplicationKey` is `wishlist-discount:{discountId}:{productId}:{userId}`. Running the notifier again
  for the same discount stores nothing new.

### Durable email delivery (SCRUM-233)

The notifier never sends mail itself. In the same transaction as the notifications it stores one
`WishlistDiscount` row per customer in the email outbox (`EmailOutbox`, `DiscountId` set, dedup key
`wishlist-discount-email:{discountId}:{userId}`). `WishlistDiscountDispatcher` (run by
`InvoiceEmailBackgroundService`) sends those rows with the same lease, row lock and back-off as the refund notices.

- An SMTP failure or a restart keeps the row: transient errors are retried with the invoice back-off
  (1, 2, 4, ... minutes). After `MaxAttempts` (6) the row becomes `Failed` with `LastError = retries_exhausted`.
  Permanent errors (rejected recipient, bad SMTP login) stop at once. Only an error code is stored, never the
  exception text or the address.
- A retry never repeats the discount or the notifications; the message id stays
  `<wishlist-discount-{discountId}-{userId}@onlinestore.invalid>`.
- The mail only lists the product names and the campaign period, and only products the customer still has on the wishlist.
- Campaign rules, checked when the mail is about to go out: a campaign that starts later is still announced; a
  cancelled campaign stops the row (`campaign_cancelled`); an ended one stops it (`campaign_ended`); a deactivated
  customer (`recipient_inactive`) or a customer with none of the products left (`nothing_to_announce`) gets nothing.
- Email goes through `IDiscountEmailSender`, chosen by the same `Email:Transport` setting (`Local` or `Smtp`)
  and `Email:From` / `Email:Smtp:*` values as the invoice emails. Addresses and message text are never logged.
- Invoice and refund delivery are unchanged. Tests: `WishlistDiscountNotifierTests` (in memory),
  `WishlistDiscountSmtpTests` (disposable SMTP server inside the test, no credentials),
  `WishlistDiscountMySqlTests` (set `ONLINESTORE_TEST_MYSQL`).
- The database needs the new `EmailOutbox.DiscountId` column: recreate the local database with the redesigned migration.
