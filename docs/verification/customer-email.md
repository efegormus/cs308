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

## Demo mailbox check (SCRUM-279)

Use the merged release candidate and an isolated database with a catalog, no customer accounts
and no queued mail. Record the commit and the UTC start time. Run the scenario first with Mailpit.
For external delivery use only the approved demonstration inbox and the private SMTP settings.
Never start an external mail worker against an existing customer database for this check.

1. Create a test buyer with synthetic billing details. Add one full-price product to their wishlist.
2. As Sales Manager, apply a 20% discount to that product. Check that only the intended buyer
   gets the notice. A separate non-owner control is covered by `verify_returns_browser.py` with Mailpit.
3. Buy two units. Save the PDF from the buyer's order screen as `invoice.pdf`.
4. Advance the delivery through In Transit and Delivered. Request one unit back, confirm receipt
   and approve the return. Read the paid unit price from the order, independent of the email.
5. Wait for all three outbox entries to reach Sent or Failed. An increased attempt count can mean
   a send is still in progress. Do not stop the worker or manually requeue a message at this point.
6. Export the three original messages from the receiving inbox as separate `.eml` files.
   Keep each run in its own private directory with the PDF and a UTF-8 `expected.json` file.
   Use the actual sender, recipient and values from that run. The example is fictional.

```json
{
  "startedUtc": "2027-01-01T12:00:00+00:00",
  "sender": "store@example.test",
  "recipient": "buyer@example.test",
  "product": "Charger",
  "order": 1,
  "invoice": "INV-2027-000001",
  "amount": "79.20"
}
```

```sh
python3 scripts/verify_demo_mail.py .local/demo-mail/inbox
python3 -I -m unittest discover -s scripts -p 'test_verify_demo_mail.py'
```

The offline checker compares the exact PDF bytes and filename, visible sender and recipients,
discount and product, order number and one-unit refund. It rejects missing, duplicate and stale
messages. It prints only UTC timestamps. Message dates come from the sender's Date header.
Record the check time, commit, source (Mailpit, Sent or recipient inbox) and result per message.
Keep private configuration, messages, PDFs and expected values out of Git and Jira.

A Sent copy confirms the contents submitted to the provider. Only the receiving mailbox can
confirm arrival. If unavailable, report that limitation and keep the separate Mailpit result.
Repeat on the candidate identified by SCRUM-287 after the SCRUM-274 enqueue change.
