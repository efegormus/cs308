# Progress demo: requirements 1, 3, 4, 5, 7 and 9

The source is the supplied Course Project.pdf (requirements on pages 1–2,
progress scope on page 4). This checklist covers that scope. Course participation,
reviewed/merged revision and grading evidence must be recorded separately; a
passing automated suite alone does not establish a grade.

| Requirement | Demonstration | Repeatable evidence |
| --- | --- | --- |
| 1 | Browse departments, select a product, add to cart. Category links filter the complete result set and survive reload. | Catalog browser check, MySQL catalog tests |
| 3 | Show stock; purchase reduces it once; manager moves the same order Processing → InTransit → Delivered; customer history updates. | Purchasing browser check, checkout/delivery MySQL tests |
| 4 | Guest cart survives login; declined payment leaves no paid order; confirmed simulated payment shows the actual invoice; download and emailed PDF match. | Purchasing browser check including Mailpit SMTP attachment comparison; invoice/outbox MySQL tests |
| 5 | From a delivered order, submit 1–5 stars and a comment; rating appears immediately, pending text is private; ProductManager approves/rejects and only approved text is public. | Real purchasing/review browser flow, moderation concurrency and ownership MySQL tests |
| 7 | Search name/description; order by effective price or units sold across categories/subcategories; sold-out products remain visible with Add to cart disabled. | Catalog browser check, query/pricing MySQL tests |
| 9 | Product page shows ID, name, model, serial, description, stock, effective price, warranty and distributor. | Product detail API tests and real browser field checks |

## Requirement map: screens, accounts, evidence and merged work (SCRUM-82)

One row per requirement. "Merged PRs" lists the pull requests merged into `main` (author, merge commit); it shows where each
part came from and is not a grade. Accounts and fixtures are in [demo data](demo-data.md). Smoke test steps and what happens
when something fails are in `docs/smoke-test.md` (SCRUM-55, its own pull request).

| Req | Screens | Accounts and fixtures | Test evidence | Merged PRs (author, merge commit) |
| --- | --- | --- | --- | --- |
| 1 | `/`, `/products`, a category in the sidebar, `/cart` | Guest; the 55 seeded products | `verify_catalog_browser.py`, `verify_responsive_browser.py` | #27 Tuna `c5f8c12`, #42 Altan `8533156`, #32 Onur `8ba0b83`, #45 Onur `550891c`, #101 Altan `6e174ca`, #103 Altan `8e99803` |
| 3 | `/product?id=`, `/orders`, `/deliveries`, `/manage/stock` | Customer, product manager; a stocked and a sold-out product | `verify_purchasing_browser.py`, checkout and stock MySQL tests, `CatalogManagement*` tests | #44 Efe `e83e109`, #47 Onur `3b76418`, #98 Onur `a41bb26`, #102 Tuna `76a0527` |
| 4 | `/cart`, `/checkout`, `/order-confirmation`, the invoice screen and PDF | Guest, then customer; the documented simulated card | `verify_purchasing_browser.py` with the Mailpit attachment comparison; invoice and outbox MySQL tests | #34 Onur `0e1a536`, #24 Taha `865024a`, #25 Rümeysa `762263e`, #36 Taha `7871344`, #74 Onur `ded9b91` |
| 5 | Product page ratings, `/orders` Rate button, `/manage/reviews` | Customer, second customer, product manager; AUDIO-002 and LAPTOPS-002 | `verify_purchasing_browser.py`, `verify_admin_browser.py`, `ReviewMySqlTests` | #66 Efe `b0d1dc3`, #67 Efe `21f2b9d`, #70 Tuna `eb86edc`, #73 Altan `abd6d51`, #77 Onur `be700e5` |
| 7 | `/products` search box, sort, In stock only, sold-out cards | Guest; sold-out products in the seed | `verify_catalog_browser.py`, `ProductSearchSortTests`, pricing tests | #19 Tuna `60702b1`, #56 Taha `3328f4c`, #71 Tuna `c2d63be`, #80 Efe `1f7ad9d` |
| 9 | `/product?id=` | Guest; any seeded product | Product detail API tests, browser field checks | #35 Onur `1e4b776`, #58 Taha `df7ed87`, #79 Efe `80d3369` |

## Product manager: catalog and stock (SCRUM-77, SCRUM-78)

These two screens are not one of the six requirements above. They are the product manager's own tools and are worth
showing because the other roles depend on them. Log in as the product manager, then:

1. Open `/manage/catalog`. The categories (with product and subcategory counts) and all products are listed.
2. Add a category called `Demo Category`, then add a product in it (all fields are required, the price cannot be negative).
   Leave the form empty once to show the field errors.
3. Edit the product. Take it off sale: the shop answers "This product could not be found." for it. Put it back on sale.
4. Try to delete `Demo Category` while it has a product: the server refuses. Delete it only when it is empty.
5. Open `/manage/stock`. Low-stock products are first. Set the new product's count to 20 and save: the shop's product page
   shows 20 at once. Try `-5`: refused. Set 0: the product shows Out of stock and the cart refuses it.
6. Open the stock screen in two windows, save one count in the first, then another in the second. The second one is
   refused and shows the new count, so a sale or another manager's change is never overwritten.

Before the real demo remove the demo category and product, or use a disposable database. Details: [catalog management](catalog-management.md).

## Rehearsal checklist (each member, before the demo)

Run it on the revision you will present and write the revision and the result in the Jira card of SCRUM-82.

- [ ] `git rev-parse --short HEAD` shows the revision you present, and the CI jobs of that revision are green, including `Browser end-to-end`.
- [ ] The database is migrated and seeded (`--seed-demo`); all four role accounts and the second customer can log in on the presentation machine.
- [ ] Product pictures load from the published app. Use a separate browser profile per role.
- [ ] The full linked scenario: guest cart, login, payment, invoice and PDF, delivery by the product manager, delivered review,
      approval. Plus a declined payment, an insufficient-stock case and an unapproved comment seen by another visitor.
- [ ] Desktop and 375 px, and a direct-link refresh on a product and on a category.
- [ ] A backup of the database and the private key file exists in a private place (never in the repository or a screenshot).
- [ ] Every member can explain their own code and design decisions.
- [ ] At least one real problem found during the rehearsal is written as a `[Bug]` card with steps and the page owner. No duplicates or placeholders.

## Grading evidence (fill from real events only)

The course counts these per demo and does not count duplicates, placeholders or work reused for a later demo. Each member
fills their own row from Jira and GitHub. Meeting participation is tracked separately.

| Member | Commits (not merges) | New unit test methods | New genuine bug reports | Sprint backlog items |
| --- | --- | --- | --- | --- |
| Tuna, 20 Nov to 27 Nov on `main` | 15 | 89 (53 backend, 36 frontend), plus 38 extra `InlineData` cases | to be filled from Jira | to be filled from Jira |
| Other members | each member fills | each member fills | each member fills | each member fills |

Tuna's numbers were counted from `git log --author=Tuna --no-merges` on `origin/main` since `2026-11-20 00:00` (without the time, git uses the current time of day and misses the morning's commits); the tests are the added `[Fact]`, `[MySqlFact]`, `[Theory]` and `test(` lines. Some of those backend tests are MySQL
tests that are skipped without `ONLINESTORE_TEST_MYSQL` and run in the CI MySQL job.

## Demo setup and rehearsal

1. Back up the existing local database, encryption keys and private credentials
   before migrating/upgrading fixtures. Apply migrations and run `--seed-demo`;
   it retains existing account passwords, inventory, purchases and review decisions.
2. Use the private credential file described in [demo data](demo-data.md).
   Verify all four roles and the second customer can log in. Check catalog images
   from the published app. Never include the credential file in a screenshot,
   Jira comment, commit or application log.
3. Start as guest: browse an off-first-page category, search, sort and select a
   stocked product. Show the serial and stock, add to cart, then log in at checkout.
4. Enter the documented successful **simulated** card. Show receipt, invoice on
   screen, PDF download and the same attachment in the receiving inbox. Real
   external inbox delivery needs the private SMTP setup in [invoices](invoices.md).
5. Switch to ProductManager and advance the order to InTransit and Delivered.
   Return to the customer's order history and follow Rate / Comment. Submit a
   rating/comment; show immediate stars and the author's Waiting for approval.
6. In a separate guest/other customer session show that pending text is absent.
   Approve as ProductManager; reload publicly and show it. Use the second customer
   or a separate delivered product to demonstrate rejection and isolation.
7. Rehearse at desktop and 375px, including direct-link refresh. Existing seeded
   live examples are AUDIO-002 for customer and LAPTOPS-002 for reviewer. Reseeding
   preserves submitted reviews; use a disposable DB for repeated blank examples.

## Automated browser run

Use a disposable local MySQL database, migrated and seeded, with the published
React app and a local Mailpit SMTP service. Supply that same database connection
and encryption-key environment to the verifier so its trusted operator command
can assign staff roles. It never exposes a role-changing HTTP endpoint.

```sh
python3 scripts/verify_catalog_browser.py --expect-seeded
python3 scripts/verify_purchasing_browser.py --operator-assembly /path/to/published/OnlineStore.dll --smtp-api-url http://127.0.0.1:8025
python3 scripts/verify_admin_browser.py --operator-assembly /path/to/published/OnlineStore.dll
python3 scripts/verify_profile_browser.py
```

These checks register unique fixture accounts and buy real seeded inventory.
They are intended for disposable local data, never a shared demo database. The
CI Browser end-to-end job runs this sequence with an isolated MySQL/Mailpit pair.
The purchasing check includes decline/success/double-submit/lost-response recovery,
actual approve/reject decisions, safe literal comment rendering, protected invoice
screens/PDFs and layouts at 1280/480/375px. The separate admin check uses controlled
response cases for its queue UI; it does not substitute for actual moderation.

## Verification record — 20 November 2026

On implementation revision `e39daa0`, 482 backend tests passed against real local
MySQL with zero skipped tests; 270 frontend and 31 Python tests also passed. The
production React build, workflow lint and complete-history secret scan passed.
All four browser verifiers passed, including the real delivered-review approval/
rejection flow, effective sale-price comparison and exact SMTP PDF attachment
comparison. A separate authenticated Gmail SMTP run accepted a new controlled
invoice email; confirmation in the recipient inbox is recorded in Jira.

The existing local demo was backed up before fixture upgrade. All five fixture
accounts could sign in, their previous passwords were retained and all product
images loaded from the published application. A separate customer/order was
created for the external SMTP rehearsal. Private SMTP/account files were not
committed. Disposable browser database/services were removed after verification.

Review/merge and the final rehearsal on the resulting main revision remain the
normal integration gate. Meeting participation and any grading evidence must be
recorded from actual events by the team.

## Integration with main — 20 November 2026

Resolved PR #68 against main `8f71d8f` while retaining SCRUM-114 login validation,
SCRUM-138 purchase colors and SCRUM-140 search hints/clear filters. The SCRUM-81
moderation queue is shared with the React screen: duplicate routes/types were
removed, both decision contracts use the same row lock, and versioned decisions
retain stale-screen protection. Cross-contract concurrency and queue adaptation
are covered by SQL/frontend tests.

Verification after integration: 510 backend tests with real MySQL and zero skips,
277 frontend tests, 31 Python tests, production publish and workflow lint passed.
Published browser checks verified category paging, clearing legacy hash filters,
global sorting and the actual purchase/delivery/review/moderation/SMTP PDF flow.

## SCRUM-141 integration — 20 November 2026

After PR #73 advanced main to `abd6d51`, PR #68 was reconciled again. The shared
SCRUM-141 review screen and its approve/reject animations, author/rating display,
queue paging, conflict recovery and dashboard updates are retained. The real
purchase-to-review browser check now targets that screen and the shared decision
API. Its real MySQL/SMTP flow and the detailed admin browser checks passed;
289 frontend tests, 31 Python tests and the production publish also passed.

## Verification record — 3 December 2026 (main `642ef5b`)

This records what is known, not what is hoped. The CI run of `642ef5b` (run 47132377492) passed all five jobs: Backend build and
test, MySQL integration tests, Frontend and script checks, Security hygiene and Browser end-to-end. The Browser end-to-end job
runs the catalog, purchasing, admin, profile and responsive scripts in that order, so all five of them passed on this revision.
The earlier revision `76a0527` (27 November) was also green.

Between the two, `main` was red for a few days. The revision `8e99803` (PR #103, the All products page) failed the Browser
end-to-end job in the catalog check: after ticking "In stock only" and then applying a minimum price, the page lost the In stock
filter, so the message "No products match these filters." never appeared. The cause was a real race in the page, not in the
test: two changes made close together both started from the same old address, and the second overwrote the first. PR #105
(`fix/catalog-filter-race`) fixed it and PR #104 followed. While `8e99803` was red, the purchasing, admin, profile and
responsive scripts did not run on it, so requirements 3, 4 and 5 were not verified there. They are covered again on `642ef5b`.

A manual check on 3 December against `8e99803` did not show the problem, because it put all three filters in the address at
once and so skipped the quick tick-then-apply sequence that triggers the race. A manual rehearsal has to use the controls
the way a visitor does.

What this record does not show: a full manual rehearsal of the linked scenario on `642ef5b` and the check of the four role
logins and the pictures on the presentation machine. They are still open items of SCRUM-82.
