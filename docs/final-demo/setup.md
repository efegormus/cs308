# Reproducible final-demo candidate (SCRUM-235)

Use a fresh, isolated local database and private state. Do not reset the everyday demonstration database. This guide
owns setup and starting fixtures; SCRUM-253 owns the full rehearsal and SCRUM-264 the grading/evidence matrix.
Merge SCRUM-257's forward migration and SCRUM-258's release-state tools before using this setup on the final candidate.
SCRUM-247 supplies the extra private-storage checks.

## Prepare

Install .NET 8, the repository's supported Node version, MySQL 8.4 client/server, and the Python packages in
`scripts/db_redesign/requirements.txt`. Put the tools on PATH. Create a mode-600 profile as described in
`docs/release-state.md`, using a **new** database named, for example, `siesta_final_demo`, a new absolute private
`dataRoot` outside the release, and a local URL. The database user needs schema-creation/migration privileges for
this explicitly isolated database. The tool accepts only local `*_demo` or `*_tests` names.

```sh
python3 scripts/final_demo.py --profile .local/final-profile.json prepare --release .local/final-candidate --initialize
python3 scripts/final_demo.py --profile .local/final-profile.json inspect
python3 scripts/release_state.py --profile .local/final-profile.json run .local/final-candidate
```

The first prepare refuses any existing tables or nonempty private state. It claims an empty/new database, creates
private data keys once, builds/publishes React and ASP.NET, applies EF migrations, copies the seed catalog and explicitly
seeds the application. No DROP or implicit reset is offered. A private `final-demo.json` binds subsequent runs to the
same host/port/database. Logs, `demo-accounts.json` and `scenario.json` stay in dataRoot. Credentials never go to stdout.

Stop the app/workers before preparing again. Repeat without `--initialize`; use `--skip-build` only to reseed the
same already-published candidate. Reseeding preserves stock edits, credentials, paid snapshots and completed demo
actions. It does **not** rewind an approved return, review, claim or delivery transition. To rehearse from the start,
restore a verified stopped-state backup into a different empty isolated target or prepare a new profile/database.
Keep matching files and keys as described in the release-state guide. Do not delete migration history.

Preparation forces local mail transport even when the profile has a real SMTP file. For an actual email presentation,
configure `smtpFile` privately and start with `release_state.py`; `.invalid` fixture recipients are not real mailboxes.
Use an explicitly registered real demo customer for live inbox delivery. For automated evidence use disposable SMTP
and `verify_purchasing_browser.py` / `verify_returns_browser.py`; do not send automated tests to personal addresses.

## Ready starting states

The profile's private `scenario.json` records actual IDs, dates and values; never hardcode a shared database ID.

| Scene | Fixture / expected starting state |
| --- | --- |
| Guest catalog/cart | 129 electronics products in 20 categories; zero-stock examples remain searchable; no login required to browse/add available stock |
| Customer purchase | `customer@onlinestore.invalid`, existing cart with PHONE-001; four staff/customer roles plus `reviewer@onlinestore.invalid` for ownership checks |
| Tracking/cancel | DEMO-PROCESSING-001 may be cancelled or advanced by ProductManager; DEMO-INTRANSIT-001 cannot be cancelled |
| Rating/comment | DEMO-RATE-LIVE-001 (AUDIO-002) is delivered and initially unreviewed; reviewer has LAPTOPS-002 ready for another live review |
| Moderation | Two initial pending comments and approved comments; ratings already public independently of moderation |
| Partial refund/report | DEMO-DELIVERED-001 buys two PHONE-001 units at the original 10% discounted price, with one refunded; the remaining original paid amount is retained |
| Live return approval | DEMO-RETURN-PENDING-001 has a requested AUDIO-001 return awaiting physical-receipt confirmation |
| Wishlist/discount | Two campaigns, three wishlist entries, three durable wishlist email tasks; update/create a campaign through SalesManager for the live action |
| Revenue chart | Paid purchases across the last three weeks plus recent purchases/refund; select a range including those dates |
| Support | One waiting reviewer chat and one assigned customer conversation with text and a real private PDF stored via IChatAttachmentStorage |

The invoice PDF upload now has a generated storage key, safe metadata and matching hash. Previously the seed stored
an absolute filename that the secure downloader correctly refused. New fixtures use the same storage API as real uploads.
The electronics campaign also now starts before its sample purchases, so the example actually demonstrates a discounted
purchase; existing paid snapshots are never rewritten. Wishlist tasks are enqueued after memberships exist and are
idempotent on repeated seeding.

## Short handoff to the rehearsal owner

1. Use separate browser profiles for Customer, SalesManager, ProductManager and SupportAgent; use another isolated
   profile for the second customer, plus an optional guest window. Ordinary windows of one profile share login cookies.
2. Keep the private account file locally for sign-in. Open the customer storefront, `/manage` for the two manager roles
   and `/support` for the agent. Staff roles are assigned by the operator/seed, not by customer registration.
3. Demonstrate guest cart retention through login and a new paid order/PDF. Move a delivery, then show the delivered-only
   review form, moderation, wishlist discount and original-price partial return/refund/report.
4. Start guest and signed-in customer support chats. Claim in the agent panel, exchange text/PDF/image/video, show customer
   context, download, then reload both sides. Known customer Closed/focus defects remain SCRUM-241/242 until their fixes merge.
5. Capture the tested commit and real outcomes. Use SCRUM-253/264 for the complete 1-18 checklist and individual explanations ([evidence matrix](evidence.md)).

Fixture dates are relative to initial creation and preserved thereafter. After 30 days, an old restored purchase is no longer
a valid return example. Use fresh isolated fixtures, not SQL edits to purchase history. Final demo date is TBA in the PDF;
consult the actual course announcement.

## Verified locally

The fresh prepare and repeated prepare are exercised against a separate MySQL database. `DemoSeedMySqlTests` verifies
five accounts/four roles, 12 paid orders/invoices, tracking states, review eligibility/moderation, pending/approved returns,
private readable support PDF, real discounted purchase and wishlist outbox tasks. It then changes stock, delivery, review,
return and claim state and proves reseeding preserves those changes and credentials. Python guard tests refuse shared
names, unowned/nonempty state, mismatched markers and unsafe release placement. No shared demo data is reset.
