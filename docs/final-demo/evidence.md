# Final demo evidence matrix (SCRUM-264)

This file maps the 18 requirements of Course Project.pdf to real screens, owners, merged pull requests, tests and open
work, and counts the development thresholds of the final demo. It is built from `origin/main` (commit `448b31f`) and from
Jira on 24 December 2026. It does not replace the rehearsal (SCRUM-253) or the setup guide ([setup.md](setup.md)).
The final demo date is not in the PDF; update the period below when the course announces it.

Rules used: only real work is counted, nothing is added to reach a number, and a shortfall is written down as a shortfall.
No credentials, personal data or private paths belong in this file.

## Requirement matrix

Owner is the person whose pull request delivered the main part. "Open" lists Sprint 5 cards that are still To Do and touch
the requirement. `Tests` names the checks in `scripts/` and `OnlineStore.Tests/`; CI runs all of them.

| Req | Screens / API | Merged PRs (author) | Tests | Open work |
| --- | --- | --- | --- | --- |
| 1 Categories, cart | `/`, `/products`, category sidebar, `/cart` | #103, #104, #105 Altan; #114 Tuna; #155 Efe | `verify_catalog_browser.py`, `verify_responsive_browser.py`, `CatalogTests`, `CartEndpointsTests`, `CartMergeTests` | none |
| 2 Product domain | Phones, tablets and other electronics, 129 products in 20 categories | #126 Rümeysa; #174 Efe | `SeedCatalogTests`, `test_seed_catalog.py`, `DemoSeedMySqlTests` | none |
| 3 Stock, order history | `/product`, `/orders`, `/deliveries`, `/manage/stock` | #108-#112 Onur; #129 Onur; #150-#154 Efe | `verify_purchasing_browser.py`, `PurchasingMySqlTests`, `OrderLifecycleTests`, `OrderHistoryTests` | SCRUM-244 concurrency check (Taha) |
| 4 Guest cart, payment, invoice | `/cart`, `/checkout`, order confirmation, invoice screen and PDF | #112, #130 Onur; #140 Efe; #147 Altan | `verify_purchasing_browser.py` with the Mailpit attachment comparison, `InvoiceMySqlTests`, `InvoiceEmailMySqlTests`, `MockPaymentTests` | SCRUM-251 email check (Taha) |
| 5 Ratings and comments | Product ratings, `/orders` Rate, `/manage/reviews` | #125 Altan; earlier #66, #67, #70, #73, #77 | `verify_purchasing_browser.py`, `verify_admin_browser.py`, `ReviewMySqlTests`, `ModerationTests`, `ProductRatingsTests` | **SCRUM-262** (Tuna): delivered-only rule and moderation through real screens |
| 6 Professional UI | Every page; redesigns of orders, wishlist, cart, product page, sales panel | #109-#112 Onur; #113 Altan; #124 Taha; #128, #131 Altan; #133-#139 Tuna | `verify_responsive_browser.py` (1280, 480 and 375 px) | SCRUM-252, SCRUM-245, SCRUM-254, SCRUM-248 (final UI passes), SCRUM-255 (default light theme) |
| 7 Search, sort, out of stock | `/products` search, sort, In stock only | #104, #105 Altan; #114, #133, #134, #139 Tuna | `verify_catalog_browser.py`, `ProductSearchSortTests`, `PricingMySqlTests` | **SCRUM-263** (Tuna): controlled-product check |
| 8 Customer and manager UIs | Customer pages; `/manage/*`, sales, support workspace | #116 Efe; #113 Altan; #153 Rümeysa; #162 Altan | `verify_admin_browser.py`, `verify_profile_browser.py` | SCRUM-245, SCRUM-252 |
| 9 Product fields | `/product?id=`, `/manage/catalog` | #169 Altan; earlier #35, #58, #79 | `verify_product_fields_browser.py`, `RequiredProductFieldsTests`, `ProductCatalogValidationTests` | none |
| 10 Four roles | Role-gated routes and API | Earlier role work (SCRUM-48); #172 Efe | `RolePolicyTests`, `AccountTests`, `verify_admin_browser.py` | SCRUM-243 role access audit (Rümeysa) |
| 11 Sales manager | Overview chart, Invoices by date, Pricing, Discounts | #113 Altan; #117 Tuna; #120 Rümeysa; #165 Tuna; #170 Altan | `verify_invoices_browser.py`, `verify_returns_browser.py` (discounts, wishlist mail, refund-aware report), `ProfitReportServiceTests`, `InvoiceList*Tests`, `WishlistDiscount*Tests` | SCRUM-249 chart against invoices, discounts and refunds (Altan) |
| 12 Product manager | `/manage/catalog`, `/manage/stock`, `/deliveries` with invoice link, review queue | #116 Efe; #153 Rümeysa; #163 Rümeysa | `CatalogManagement*Tests`, `DeliveryInvoiceApiTests`, `verify_admin_browser.py` | SCRUM-244 |
| 13 Live support | Customer launcher and chat, agent workspace, attachments | #156, #157 Efe; #158, #159 Onur; #161 Taha; #162 Altan; #166 Tuna | `verify_support_browser.py`, `SupportChat*Tests`, `ChatAttachmentMySqlTests`, `ChatUploadTests` | SCRUM-241 and SCRUM-242 (bugs, Onur), SCRUM-254, SCRUM-248, SCRUM-259, SCRUM-250 |
| 14 Customer profile | Profile, wishlist, orders, cancel, return | #122, #123 Rümeysa; #145, #146 Taha; #129 Onur | `verify_profile_browser.py`, `CustomerProfile*Tests`, `CancellationMySqlTests`, `WishlistEndpointsTests` | none |
| 15 Mock card payment | Checkout card form | #130 Onur; #172 Efe | `MockPaymentTests`, `verify_purchasing_browser.py`; `PrivateDocumentStorageTests` for stored documents | none |
| 16 Returns | `/orders` return request, `/manage/returns` with receipt confirmation | #122, #123, #164 Rümeysa; #165, #167 Tuna; #127 Efe | `verify_returns_browser.py`, `ReturnRequestMySqlTests`, `ReturnDecisionMySqlTests`, `ReturnPolicyTests` | SCRUM-246 end-to-end check (Rümeysa) |
| 17 Security | Password hashing, role checks, headers, private files | #145 Taha; #149 Altan; #172, #173 Efe | `SecurityHeadersTests`, `RolePolicyTests`, `PrivateDocumentStorageTests`, `OutboxUpgradeMySqlTests` | SCRUM-243 |
| 18 Concurrency | Stock, return approvals, chat claim | #146 Taha; #166 Tuna | `PurchasingMySqlTests`, `ReturnDecisionMySqlTests`, `SupportChatHubMySqlTests`, `verify_support_browser.py` (two agents claim one chat) | SCRUM-244, SCRUM-250 |

Known state of `main` on 24 December: the `Browser end-to-end` job is red at `verify_invoices_browser.py` line 227. The
check wants a button height of at least 44 px and the "Open" invoice button measured 43.99997 px. This is a rounding
difference in a check from SCRUM-260 (Altan), not a missing feature. Requirements 4 and 11 are not fully proven by CI until
it is fixed.

## Development thresholds

Period used: **28 November 2026 to 23 December 2026**, after the progress-demo window of 20 to 27 November. Change it
when the final date is announced. Commits are on `origin/main`, merges excluded.

### Commits per member (needs at least 5 each)

| Member | Commits |
| --- | --- |
| Rümeysa Şahin | 57 |
| Altan Kemer | 48 |
| Efe Görmüş | 41 |
| Tuna Kemer | 26 |
| Taha Ünal | 12 |
| Onur Utku Batmaz | 10 |

All six members are above 5. The count covers every change, so the 5 *meaningful* commits per person still have to be the
ones listed in the pull requests above; a member can check their own with `git log --author=<name> --no-merges --since="2026-11-28"`.

### New unit test cases (team needs at least 25)

Counted as added `[Fact]`, `[MySqlFact]`, `[Theory]`, `it(`, `test(` and `def test_` lines in the same period.

| Member | Added test declarations |
| --- | --- |
| Altan | 151 |
| Onur | 117 |
| Rümeysa | 116 |
| Taha | 62 |
| Efe | 59 |
| Tuna | 41 |
| **Team** | **546** |

The count includes MySQL tests that CI runs and a plain run skips. `InlineData` rows add more cases and are not counted.
The number counts added lines, so a moved or renamed test file can add to it; it is far above 25 in any case.

### New genuine bug reports (team needs at least 5)

19 `[Bug]` cards created since 28 November, each with a distinct problem. The assignee is shown; check the reporter in Jira
before presenting.

| Cards | Subject |
| --- | --- |
| SCRUM-192, 202, 208 (Tuna) | Console 401 on anonymous visits, invalid price filter in the address, long search word widening the page |
| SCRUM-203, 204, 205 (Taha) | Invalid tax ID and email accepted, stale-tab profile overwrite, blank page for unknown address |
| SCRUM-206, 209, 211 (Onur) | Checkout error wording and position, cancelled order still Confirmed, wrong page position after actions |
| SCRUM-207 (Altan) | Printed invoice with light text |
| SCRUM-210, 257 (Efe) | Invoice numbers skipping, missing forward migration for the wishlist outbox |
| SCRUM-225, 226, 227 (Rümeysa) | Stock list limited to 50, stale deliveries list, same error for two delete cases |
| SCRUM-233 (Taha) | Wishlist email could not retry after an SMTP failure |
| SCRUM-241, 242 (Onur) | Chat ignores Closed, chat field loses focus (found by the support check, still open) |
| SCRUM-256 (Tuna) | Admin check counted the approval request too early |

The rehearsal (SCRUM-253) is expected to add more; cards must be real findings with steps, never placeholders.

### Sprint backlog items (team needs at least 30)

- Sprint 5 holds 36 cards: 18 Done and 18 open (To Do, plus this card In Progress). The open ones alone do not prove the
  threshold, as the card says.
- 91 cards were resolved since 28 November. Six of them have no assignee (SCRUM-84, 99, 101, 102, 104, 105) and look like
  cleanup of old cards, so they are left out: **85 completed cards** with an owner, which is above 30.

## Contribution and one question per member

Written from each member's merged work. Each member should correct the text to their own words before the demo.

| Member | What they delivered in the period | A question they should be able to answer |
| --- | --- | --- |
| Tuna | Search and sort edge cases, address and input hardening, catalog and demo documents, the wishlist/returns/support browser checks, the approval-race fix | How does the returns check prove the refund amount equals the paid price and not the current price? |
| Efe | Catalog counts, secure support attachment storage and downloads, sensitive-data audit, release storage and restore, final-demo fixtures | How are private files and data keys kept across a rebuild, and what happens if the keys are lost? |
| Altan | All-products page, sales manager redesign, product page, support agent workspace, invoice list by date, security headers | How does the invoice list handle a date range that crosses a day boundary and time zone? |
| Rümeysa | Return request and decision, receipt confirmation, delivery invoice buttons, invoice date range, real product catalog | Why can two managers approving one return not refund twice? |
| Taha | Profile validation and stale-write refusal, not-found page, support backend contract, durable wishlist emails | How does a wishlist email survive an SMTP outage without sending twice? |
| Onur | Order, wishlist, cart and checkout polish, cancelled-order payment status, customer chat with attachments and recovery | How does the customer chat recover after a reload without showing another person's history? |

## Still open for this card

- Keep this file in step with SCRUM-253 findings once the rehearsal has run.
- Re-count the period and the counts above when the course announces the final date.
- Fix or accept the red invoice check before presenting requirements 4 and 11.
