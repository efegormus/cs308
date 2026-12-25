# Concurrency check (SCRUM-244, requirement 18)

`OnlineStore.Tests/ConcurrencyMySqlTests.cs` runs these races on real MySQL. Set `ONLINESTORE_TEST_MYSQL`
(see [ci.md](../ci.md)) and run `dotnet test --filter FullyQualifiedName~ConcurrencyMySql`.

| Race | Rounds | Result |
|---|---|---|
| Two customers buy the last unit | 10 | one order, one 409, stock 0 |
| A declined payment beside a sale | 10 | one order, one 402, the declined cart is kept |
| Stock edit beside a checkout | 10 | edit then sale, or sale then 409 for the edit |
| Two sales managers approve one return | 10 | one refund, restock, email task and notification; the other gets `AlreadyDecided` |
| Approval while the same customer buys that product | forced interleaving | both succeed (deadlocked before the fix) |

A save failure that rolls back a checkout is covered by `PurchasingMySqlTests`.

## Found and fixed: approval against checkout deadlock

Checkout locks the customer row, then the cart, then the products. An approval locked the order, restocked the
product, then inserted a notification and an email task that reference the customer, which makes MySQL share-lock
the customer row. With both at once for the same customer and product, each waited for the other and MySQL aborted
one of them with a deadlock. The approval now share-locks the customer row before anything else.

## Locking decisions

- Checkout: customer, cart, cart lines, products in id order (exclusive). Stock also has a conditional `UPDATE`.
- Return approval or rejection: customer (shared), order, order line, return request, then the product.
- Cancellation: order, shipments, then products in id order. It inserts no row that references the customer.
- Stock edit: one conditional `UPDATE` with the count the manager saw; a stale count is a 409.

The application does not retry a transaction that MySQL aborts. The races above do not prove that no other
interleaving can deadlock.
