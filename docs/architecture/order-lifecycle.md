# Order and payment lifecycle

Course Project.pdf requires processing, in-transit and delivered fulfillment,
cancellation only during processing, and returns of delivered products within
30 days of purchase. Payment and fulfillment are separate concerns.

```mermaid
stateDiagram-v2
    [*] --> Processing
    Processing --> InTransit: payment confirmed
    InTransit --> Delivered: payment confirmed
    Processing --> Cancelled
```

OrderStatus values are Processing, InTransit, Delivered, Cancelled. PaymentStatus
values in MySQL are Pending, Confirmed, Failed and Refunded. The C# enum also includes
Unknown for legacy reconciliation. The database constraint excludes that value.
The database checks allowed values and blocks unpaid shipping/delivery. Refunded
is compatible with an already delivered order, not an in-transit shipment.

## Domain operations

- `Order.ConfirmPayment(utcTime)` confirms a pending/failed payment once and
  preserves PurchasedAt on retry. It cannot confirm a cancelled order.
- `Order.RecordPaymentFailure()` leaves fulfillment Processing and does not set
  a purchase date. Confirmation may be retried through the checkout service.
- `Order.TransitionTo(target, utcTime)` allows only the diagram's transitions;
  it rejects unpaid shipments, skipping delivery stages, reversals and changes
  after cancellation/delivery. DeliveredAt is recorded on delivery.
- `Order.CanRequestReturn(utcTime)` requires delivery, confirmed payment, a known
  PurchasedAt, and an elapsed interval of no more than 30 days from purchase.
  Delivery does not restart the clock. The [return service](../api/returns.md) checks ownership and
  quantities before a manager can approve the request.
- `OrderItem.Snapshot(product, quantity, paidUnitPrice)` copies name, final paid
  unit price and unit cost. The server supplies the optional discounted price;
  otherwise Product.Price is used. Cost is the explicit product cost, or 50% of
  the paid price by default. The factory does not modify the tracked product.
  Later product/discount changes do not change the purchase snapshot.

Operation timestamps use UTC. The domain methods guard state transitions.
[CheckoutService](../../OnlineStore/Purchasing/CheckoutService.cs) coordinates payment, stock and order writes.
[CancellationService](../../OnlineStore/Purchasing/CancellationService.cs) restores inventory and records a completed mock refund for a paid cancellation.
The original payment remains confirmed for reporting. The order summary shows Refunded.

See [checkout and delivery](../api/purchasing.md) for the HTTP contract, locking and retries, and [database mappings](../database/migration-notes.md) for storage.
