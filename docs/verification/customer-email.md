# Customer email check (SCRUM-251, requirements 4, 11 and 16)

`OnlineStore.Tests/CustomerEmailSmtpMySqlTests.cs` uses real MySQL, the real SMTP senders and a disposable SMTP server
on 127.0.0.1. Set `ONLINESTORE_TEST_MYSQL` and run `dotnet test --filter FullyQualifiedName~CustomerEmailSmtp`.

| Email | What is checked |
|---|---|
| Invoice | first send refused (451), a new dispatcher delivers the PDF once to the buyer |
| Wishlist discount | only the active owner of the product gets it; a repeated run queues nothing |
| Approved return | states the discounted amount that was paid; a repeated approval queues nothing |
| Invoice and return, server always refusing | stops after 12 attempts with `retries_exhausted` |

Concurrent dispatch and expired leases are covered by `InvoiceEmailMySqlTests` and `WishlistDiscountMySqlTests`.

## Retry limits

The invoice and return emails retried forever. They now stop after 12 attempts (delays of 1, 2, 4, 8, 16, 32 and then
60 minutes, a little over six hours). The wishlist email keeps its limit of 6. A stopped task stays in `EmailOutbox`
with status `Failed`; nothing sends it again automatically.

## Delivery guarantee

Delivery is at least once, not exactly once: if the process stops after the SMTP server accepted a mail and before
the database recorded it, the mail is sent again with the same `Message-ID`.

## Not checked

The configured demo inbox. It needs the team's SMTP settings (`scripts/configure_smtp.py`); buy with a test customer,
approve a return and discount a wishlisted product, then look in that inbox. Do not commit the credentials.
