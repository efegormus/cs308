> SCRUM-119 storage update: the queue is the `EmailOutbox` table, linked to an issued
> invoice. Status is Pending/Sending/Sent/Failed; EmailedAt is derived from SentAt.
> See [current mapping and retry flow](db-redesign/migration-notes.md).

# Invoices (SCRUM-74)

Every paid order gets exactly one numbered PDF invoice. The code is in `OnlineStore/Invoicing/`.

## How an invoice is issued

1. `POST /api/customer/checkout` commits the purchase (payment, stock, order) first.
2. It then calls `InvoiceService.EnsureAsync`, which adds one `Invoices` row and writes the PDF.
3. If step 2 fails, the purchase stays committed and the receipt says `invoiceStatus: "Pending"`.
   The next `GET /api/customer/orders/{id}` or invoice download tries again.

`EnsureAsync` is safe to call any number of times, also at the same time from several requests:
the unique index on `Invoices.OrderId` lets only one row in, and the others reuse it. It never
changes stock, payment or order status.

## Numbering and legacy gaps (SCRUM-210)

Earlier invoices used `Order.Id` as their suffix. MySQL auto-increment IDs are
not a gapless counter: even a rolled-back insert can consume an ID. An order-ID
gap therefore propagated directly into the invoice list; it does not by itself
mean a paid order or PDF disappeared. The real-MySQL regression test reproduces
this with a rolled-back order between two successful purchases.

New invoices use a separate yearly series derived from the largest **committed
invoice number** for that purchase year. Issuance holds a database-specific MySQL
named lock on the same physical connection until PDF storage and invoice insertion
finish. The invoice row commits through EF's SaveChanges transaction before the
lock is released. A failed PDF/write does not reserve a number; retries of an
issued order reuse its stored number/document. Concurrent issuers of different
orders receive distinct consecutive numbers. The first invoice in a new purchase
year starts at 000001. Order IDs remain independently generated and may have gaps.
No schema migration or destructive reset is required.

Existing numbers, purchase snapshots, PDFs and email references are not rewritten.
An upgraded database continues after the highest existing number for the year
(e.g. legacy 000064 → new 000065); historic gaps remain explained here. Do not
renumber already issued documents or delete invoice records to make a list look
consecutive. Deploy the updated issuer to every app instance together; mixed old
and new issuers do not share the numbering policy. The advisory lock applies to
our single MySQL server; this is not a multi-primary numbering scheme.

## What is printed

Only purchase-time data: the invoice number (`INV-<purchase year>-<invoice sequence, at least 6 digits>`), order
number, purchase and issue dates, the customer name, tax ID and address snapshots, every line with
the quantity and the unit price actually paid (discounts included), and the total in TRY. Later
changes to the customer profile or to product prices never change an issued invoice.

## Storage

PDFs use layout-versioned private file keys and are downloaded as `<invoice number>.pdf`.
They are kept outside `wwwroot` so the static file middleware can never serve them. The folder is `App_Data/invoices` under the project by default (ignored by
Git); set `Invoices:StoragePath` to use another one. If a file is lost, it is rebuilt from the
stored snapshots, so its content stays the same. The storage key is never sent to the browser.

## Who can download

| Endpoint | Who |
| --- | --- |
| `GET /api/customer/orders/{id}/invoice` | The customer who owns the order. Anyone else gets 404. |
| `GET /api/sales/invoices/{orderId}` | Sales managers |
| `GET /api/product-management/invoices/{orderId}` | Product managers (delivery department) |

All answers are `application/pdf` with `Cache-Control: no-store`. They are sent as a download
(`Content-Disposition: attachment`). The two staff endpoints also take `?inline=true`, which sends
`Content-Disposition: inline` with the same file name, so the browser shows the PDF instead of saving it
(SCRUM-86).

## Invoices on the Deliveries screen (SCRUM-232)

The product manager (delivery department) opens the invoice of each delivery from
`/manage/deliveries`. Every row's **Actions** cell has **View invoice** and **Download invoice**
under the delivery step. Both use `GET /api/product-management/invoices/{orderId}` with the row's
order ID (`?inline=true` for View); no other address is used and no new endpoint was added.

- The PDF is fetched first. View opens a tab during the click and shows the PDF in it once it has
  arrived; Download saves it as `<invoice number>.pdf` (a name taken from `Content-Disposition` only
  when it looks like `INV-....pdf`).
- If the PDF cannot be loaded, the tab is closed again and the row says why: 404 (unpaid order or
  invoice not issued yet) "not ready yet", 403 wrong role, 503 try again, a non-PDF answer "could
  not be read", a blocked pop-up "allow pop-ups or use Download invoice". A 401 ends the session and
  the login page opens, as for every other panel request.
- Invoice actions never change the delivery: no status request is sent and the delivery buttons
  keep working.
- Both are real buttons named with the order ("View invoice for order #12 (opens in a new tab)"),
  so Tab, Enter and Space work; while one loads it is `aria-disabled` instead of `disabled`, so focus
  stays on it.

## Invoices in a date range (SCRUM-86)

`GET /api/sales/invoices?from=2026-11-01T00:00:00Z&to=2026-12-01T00:00:00Z` (sales managers only)
lists the invoices whose issue time is in the half-open range `[from, to)`, newest first, one page
at a time (SCRUM-153).

- `from` and `to` need an explicit offset (`Z` or `+03:00`), `from < to`, and at most 366 days
  between them. Anything else answers 400 with a `dateRange` validation problem.
- Each row has the order ID, invoice number, issue time (UTC), the customer name snapshot, the total,
  the currency and `pdfUrl` (`/api/sales/invoices/{orderId}`). Tax ID and address are not listed; they
  stay on the PDF.
- `page` (from 1, default 1, at most 10000) and `pageSize` (1 to 100, default 25) choose the page;
  anything else answers 400 with a `page` validation problem. `count`, `total` and `totalPages` always
  cover every invoice in the range. A page past the last one answers an empty list with the same
  totals. Invoices issued at the same moment are ordered by the newest invoice ID, so pages never
  overlap.

```json
{
  "from": "2026-11-01T00:00:00+00:00", "to": "2026-12-01T00:00:00+00:00", "currencyCode": "TRY",
  "page": 1, "pageSize": 25, "totalPages": 1, "count": 1, "total": 1000.00,
  "invoices": [
    { "orderId": 801, "invoiceNumber": "INV-2026-000801", "issuedAt": "2026-11-09T12:00:00+00:00",
      "customerName": "Ada Lovelace", "total": 1000.00, "currencyCode": "TRY", "pdfUrl": "/api/sales/invoices/801" }
  ]
}
```

The sales manager's **Invoices** screen (`/manage/invoices`) has From and To date fields. Both days
are included and are the manager's own calendar days (the browser's time zone): the page sends local
midnight of the first day up to, but not including, local midnight after the last day, as UTC. For
9 to 10 November 2026 in Turkey (UTC+3) that is `[2026-11-08T21:00:00Z, 2026-11-10T21:00:00Z)`. An
invoice issued exactly at the first midnight is listed, one issued exactly at the last midnight
belongs to the next day. Midnights come from the calendar, so a day with a clock change (23 or 25
hours) is still one whole day, and managers in two time zones can see different invoices for the
same dates. The chosen days stay in the address
(`?from=2026-11-01&to=2026-11-30`); without them the screen shows the last 30 days. **Previous**
and **Next** move between pages, and the page is kept in the address too (`&page=2`). Choosing new
dates goes back to page 1. Each row shows the
customer and has **Open** (the PDF in a new tab), **Print** (the browser's print dialog) and **PDF**
(download).

Dates that are not valid (reversed, not a real day, missing or more than 366 days apart), typed or in
the address, show the reason under the fields, mark the wrong fields and send no request (SCRUM-260).
A list is only shown under the dates it was loaded for: when other dates cannot be loaded, the old
invoices and total disappear.

**Open** and **PDF** fetch the file first, like the Deliveries screen (`frontend/src/lib/invoice-file.js`,
`useInvoiceFile.js`). If that fails, the row says why and no broken tab stays open: 404 "was not
found", 403 wrong role, 500 or 503 try again, a blocked pop-up "use PDF". A 401 opens the login page,
which returns to the same dates.

**Print** fetches the file the same way and prints it from a hidden frame with a `blob:` address, which
the security policy allows with `frame-src 'self' blob:` (`components/admin/printPdf.js`). The API's own
address cannot be framed (`frame-ancestors 'none'`). There is never more than one frame: a double click is
ignored, and the frame and its blob address are removed when the dialog closes, when another invoice is
printed, or after a minute. If the browser refuses, the row suggests Open.

## Library

PDFs are made with [QuestPDF](https://www.questpdf.com/) under its free Community license, which
covers this course project. The license is set in `InvoiceDocument`.

## Tests

`InvoiceTests` (no database) and `InvoiceMySqlTests` (MySQL) cover totals with discounted prices,
snapshot stability, idempotent and concurrent generation, a lost file, storage key checks and who
can download.
`DeliveryInvoiceApiTests` (no database) checks the product manager's PDF address over HTTP: 200 with
`inline` or `attachment`, 401 for a guest, 403 for a customer, sales manager or support agent, 404 for an
unpaid or unknown order. `frontend/src/lib/delivery-invoice.test.js` and `scripts/verify_admin_browser.py`
cover the Deliveries screen buttons.
`InvoiceListServiceTests` and `InvoiceListApiTests` (no database) cover the date range filter: the
included start and excluded end, ranges with an offset, order, pages and page limits, range validation,
who can list invoices and inline PDFs. `frontend/src/lib/invoice-list.test.js` covers turning the
picked days into the API range.
`InvoiceListMySqlTests` (MySQL) checks invoices one microsecond before, at and after both edges of the
range, and that a PDF keeps the paid prices after a later discount, price change and refund.
`scripts/verify_invoices_browser.py` repeats this in a browser against the real API, database and PDF
files, without mocks: two time zones, invalid dates in the address, keyboard use at 375 and 1280px, a
PDF that is lost, cannot be written or is not found, and an ended session. It changes issue dates with
SQL and damages one of its own PDF files, so it needs `--disposable-database` and refuses the
development container `cs308-mysql-*`. It needs 6 of the 10 login/register attempts a minute and waits
for `Retry-After` once if other checks used them up.

## Invoice email delivery (SCRUM-75)

After checkout commits, an idempotent enqueue records one `EmailOutbox` row per
confirmed order. Its immutable recipient is `Order.EmailSnapshot`, never the current profile.
The worker also reconciles confirmed orders missing a row, recovering a crash or outage in the
post-commit enqueue gap. This includes pre-existing confirmed purchases when first enabled,
except invoices that already have a successfully sent row (`Status = 'Sent'`, `SentAt` set). Reconciliation
isolates failures per order, and dispatch runs separately even when reconciliation fails.
Invoice storage being unavailable does not prevent enqueueing.

The hosted worker polls every 10 seconds, processing up to 50 deliveries per poll. It atomically
claims a due row with a five-minute database lease and unique ownership token, then holds a row
lock during the bounded send operation. Competing workers cannot send the same delivery
simultaneously, even if a slow operation outlives the lease. A crashed worker's lease expires;
the next poll recovers it. Apply the `RedesignedStore` baseline migration before starting workers.

The worker obtains the attachment through `InvoiceService.GetPdfAsync`, preserving its filename
and bytes. It sends with stable `Message-ID: <invoice-order-{OrderId}@onlinestore.invalid>`.
Success atomically sets `Status = 'Sent'` and `SentAt` (the invoice's `EmailedAt` is derived from it); successfully recorded rows
are never sent again. Failures persist attempt count, last attempt, a safe error category and
next attempt, releasing the lease. Backoff is 1, 2, 4, 8, 16, 32, then 60 minutes, capped at
60 minutes for subsequent transient failures. SMTP 4xx responses, network failures, document
I/O failures and send timeouts retry. Permanent recipient rejection, SMTP authentication or
configuration failures and unexpected non-retryable errors set `Status = 'Failed'` and retain a safe
`LastError` code; failed rows cannot be claimed. Shutdown cancellation leaves a recoverable
lease without recording an ordinary failure. No exception text,
recipient, credentials, content or PDF bytes are logged by delivery code.

A retryable failure is tried at most 12 times, then the task stops with `retries_exhausted`
(SCRUM-251, [verification/customer-email.md](verification/customer-email.md)).

SMTP cannot offer exactly-once delivery: a crash or connection loss after the server accepts
mail but before success is recorded can cause a retry. Stable Message-ID helps downstream
deduplication but does not guarantee it. Recorded success is never automatically reset.
Email retries never run checkout, charge payment, or update stock/order state.

### Configuration and local sink

Development defaults to `Email:Transport=Local`. The singleton `LocalInvoiceEmailSender.Messages`
retains only the newest 20 messages in memory for local inspection/tests, evicting the oldest.
It copies each PDF once on ingestion and does not copy PDF bytes on inspection, requires no credentials, and
is cleared on process restart. There is no public mailbox endpoint. Local delivery is recorded
as successful, so use disposable development data when testing. Production defaults to `Smtp`.
An explicit `Email:Transport=Local` can also be used for isolated tests.

Set SMTP values with environment variables (shown below) or .NET User Secrets. Never put
credentials in committed settings files. The built-in .NET SMTP client is used.

| Environment variable | Meaning/default |
| --- | --- |
| `Email__Transport` | `Local` or `Smtp` |
| `Email__From` | Required SMTP sender mailbox |
| `Email__Smtp__Host` | Required SMTP server |
| `Email__Smtp__Port` | 587 |
| `Email__Smtp__EnableSsl` | true (STARTTLS) |
| `Email__Smtp__Username` | Optional username for authenticated SMTP |
| `Email__Smtp__Password` | Password from environment/User Secrets |

For example, `dotnet user-secrets set "Email:Smtp:Host" "smtp.example.com" --project OnlineStore`.
Configure sender and authentication through the same mechanism. Missing or invalid SMTP
settings stop email delivery for manual correction without failing purchases. Sends have a one-minute cancellation
timeout; shutdown leaves a recoverable lease when processing cannot complete.

Operators can distinguish `Sent` (`SentAt` set), `Failed` (stopped, `LastError` holds the safe
error code), `Pending` (waiting for its `NextAttemptAt`, possibly after a retryable error kept in
`LastError`) and `Sending` (claimed by a worker). `LeaseExpiresAt` identifies an active claim; an
expired lease on a `Sending` row is reclaimed by the next poll. After correcting the underlying
problem of a `Failed` delivery, an operator may explicitly set `Status = 'Pending'`, clear
`LastError` and set `NextAttemptAt` to UTC now, only where `Status = 'Failed'`, `SentAt IS NULL` and
`LeaseExpiresAt IS NULL`. `AttemptCount` is kept and only affects the next backoff. Never reset
successful delivery evidence. There is no public retry/reset endpoint.

`InvoiceEmailTests` covers the credential-free local sink, snapshot enqueue and capped backoff.
`InvoiceEmailMySqlTests` uses the existing guarded local disposable `*_tests` fixture for real
atomic claims, concurrency, retries, crash recovery, PDF identity and purchase isolation.

## Invoice displayed on screen (SCRUM-145)

The React order confirmation includes the full invoice, rather than only a PDF
link: invoice number, issue/purchase dates, customer/tax/address snapshots, paid
line prices, quantities and TRY total. `GET /api/customer/orders/{id}/invoice/details`
returns the same `InvoiceData` used by the PDF renderer, with `Cache-Control: no-store`.
It requires Customer and order ownership; another customer gets 404, staff 403,
and anonymous callers 401. Profile/product edits cannot alter these snapshots.
Print and protected PDF download actions remain available.

## Private Gmail SMTP setup

Use a sender account with two-step verification and an available Google app
password. Managed school accounts may restrict this; a personal Gmail account
can be the sender while the buyer's school address receives the invoice. Google
instructions: [app passwords](https://support.google.com/mail/answer/185833?hl=en).
Never paste either the ordinary account password or app password into chat/Jira.

```sh
python3 scripts/configure_smtp.py --sender sender@gmail.com --recipient buyer@example.com
```

This prompts invisibly, verifies STARTTLS/login against `smtp.gmail.com:587`,
then atomically saves the working settings in ignored `.local/smtp.json` (0600
on Unix). Both `scripts/dev.py run` and `scripts/redesign_db.py run` load it;
explicit process variables take precedence. `ONLINESTORE_SMTP_FILE` selects a
private file outside the current checkout. Direct `dotnet` launches still need
User Secrets or SMTP environment settings. The `--recipient` value is a setup
note only: actual invoices go to the purchasing account's immutable email
snapshot. Register/sign in with the intended receiving address before purchasing.
Do not change an existing order's recipient or reset a Sent outbox row to test
SMTP; create a new controlled purchase.

CI uses pinned Mailpit v1.34.0 as an isolated SMTP inbox, without real credentials.
The purchasing browser verifier polls that inbox and compares the decoded PDF
attachment byte-for-byte with the protected customer download. This proves SMTP
and attachment behavior; delivery to a real Gmail/school inbox additionally
requires successful sender authentication and a new purchase with that recipient.

## Demo: send the invoice email to a real inbox with environment variables (SCRUM-144)

This is the quick way to run the demo without a settings file; `scripts/configure_smtp.py` (see Private Gmail SMTP setup above) is the alternative. Progress Demo requirement: a PDF copy of the invoice is emailed to the customer. With the default
`Email:Transport=Local` nothing leaves the machine, so for the demo switch to SMTP on the demo
computer. Nothing in this section is committed: the credentials only live in the terminal that
starts the app.

1. **Mailbox.** Use a demo Gmail account that is not anyone's main mailbox. Turn on 2-Step
   Verification, then create an app password at <https://myaccount.google.com/apppasswords> (16
   letters; remove the spaces when you use it). Revoke it after the demo.
2. **Settings.** In the same PowerShell window that starts the app (repository root), replace the
   two example values:

   ```powershell
   $env:Email__Transport = "Smtp"
   $env:Email__From = "demo.account@gmail.com"
   $env:Email__Smtp__Host = "smtp.gmail.com"
   $env:Email__Smtp__Port = "587"
   $env:Email__Smtp__EnableSsl = "true"
   $env:Email__Smtp__Username = "demo.account@gmail.com"
   $env:Email__Smtp__Password = Read-Host "App password"
   py scripts/dev.py run
   ```

   `Email__From` must be the same Gmail address as the username, Gmail rejects or rewrites other
   senders. The helper passes the terminal's environment on to the app. In a bash shell use
   `export Email__Transport=Smtp` and so on.
3. **Customer.** The invoice goes to the email address stored on the order at checkout
   (`Order.EmailSnapshot`). The seeded demo accounts use `@onlinestore.invalid` addresses, which can
   never receive mail, so register a new customer with an inbox you can open, add a product to the
   cart and pay with the mock test card.
4. **Check.** The worker polls every 10 seconds, so the email arrives within about a minute: subject
   `Invoice for order <id>` with the invoice PDF attached (look in Spam the first time). Seeded
   orders for `@onlinestore.invalid` recipients cannot be delivered and may end up as `Failed`; that
   is expected and does not affect purchases.
5. **If nothing arrives.** Look at the newest outbox rows. `LastError` is a safe error code, never
   the server's message:

   ```powershell
   $pw = (Get-Content .local\mysql-password -Raw).Trim()
   docker exec -e MYSQL_PWD=$pw cs308-mysql-1 mysql -uonlinestore onlinestore -e "SELECT Id, Status, AttemptCount, LastError, NextAttemptAt, SentAt FROM EmailOutbox ORDER BY Id DESC LIMIT 5;"
   ```

   `Sent` means the SMTP server accepted the mail. `Pending` with a `LastError` is a retry in
   progress. `Failed` usually means a wrong password, a wrong `Email__From` or a refused recipient;
   fix the setting, restart the app and, only for a `Failed` row that was never sent, follow the reset
   steps above.
6. **Back to normal.** Close the terminal (or start the app without the `Email__` variables) to
   return to `Local`. Never put the app password in a committed file, a screenshot or a chat.


## Customer-facing references and PDF layout

Customer order history, dashboard, receipt and cancellation/return prompts do not
print the global order ID. The invoice number remains the document reference;
order IDs still identify API routes and staff fulfillment records. Invoice email
subjects use the invoice number rather than an order ID.

PDF layout `NO-ORDER-V1` omits the order-number line. Its private file key is
`<invoice number>-NO-ORDER-V1.pdf`; the downloaded attachment keeps the public
filename `<invoice number>.pdf`. On the next invoice read, an older cached layout
is regenerated from the original purchase/invoice snapshots and its stored hash
is refreshed. The invoice number, dates, paid amounts and customer snapshots stay
unchanged. Original files are retained; already sent attachments are unchanged
and sent outbox records are not re-enqueued just for a layout update.
