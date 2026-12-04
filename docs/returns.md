# Returns and refunds (SCRUM-89)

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
  approval.

The rules live in `OnlineStore/Returns/ReturnPolicy.cs` and are unit tested in `ReturnPolicyTests`.

## HTTP contract

All responses are private (`Cache-Control: no-store`). Unknown input properties are rejected. Mutations need the
`X-CSRF-TOKEN` header from `/api/auth/csrf`.

| Method and path | Role | Result |
| --- | --- | --- |
| `POST /api/customer/orders/{id}/returns` | Customer + CSRF | 201 with the new request. 404 for another customer's order or a product that is not in the order; 409 when the order is not delivered, the 30-day window ended or every delivered unit is already in a request; 400 for a quantity above what can still be returned |
| `GET /api/customer/returns?beforeId=` | Customer | The caller's own requests, newest first, 50 per page, with `nextBeforeId` |
| `GET /api/sales/returns?status=Requested&beforeId=` | SalesManager | The queue: every customer's requests, newest first, 50 per page. `status` is optional (`Requested`, `Received`, `Approved`, `Rejected`); any other value answers 400 |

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

## Order history

`GET /api/customer/orders` adds three fields to every order:

- `returnDeadline`: `purchasedAt` + 30 days for a delivered order, otherwise `null`.
- `canReturn`: `true` while a delivered order is inside its window.
- `returnItems`: the delivered lines with `productId`, `name`, `unitPrice` (paid), `returnable` (units that can still
  be asked for), `pending` (in a request that waits for the sales manager) and `refunded`.

The **My orders** page shows a **Request a return** button while `canReturn` is true and some line has returnable
units. The form asks for the product, the quantity and an optional reason, and shows the refund amount. Pending and
refunded units are listed under the order.

## Tests

- `ReturnPolicyTests`: the 30-day window, late delivery, quantities and the refund amount (no database).
- `ReturnRequestMySqlTests`: the API rules on real MySQL, including the discounted price, the 30-day limit, another
  customer's order and three requests at the same time. They need `ONLINESTORE_TEST_MYSQL` (see
  `docs/local-development.md`).
- `OrderHistoryTests.List_DeliveredOrderShowsReturnableUnitsAndTheReturnDeadline`.
- `frontend/src/lib/return-request.test.js`: what the form offers, validation and the API client.
