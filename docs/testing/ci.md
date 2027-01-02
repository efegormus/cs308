# Continuous integration

The [workflow](../../.github/workflows/ci.yml) runs on pull requests and pushes to `main`. It has no path filters. A new push to a PR cancels its superseded run. All jobs use Ubuntu 24.04. The workflow has read-only repository access and uses disposable credentials.

## Jobs

| GitHub check | What it runs |
| --- | --- |
| Backend build and test | Restores and builds the .NET solution, then runs xUnit without a live database. |
| MySQL integration tests | Runs the MySQL tests on the [isolated MySQL service](../../.github/actions/start-mysql/action.yml). The [TRX check](../../scripts/ci_require_executed.py) fails if no tests pass or any are skipped. |
| Browser end-to-end | Publishes React and ASP.NET, applies migrations, seeds the full demo and runs the [browser checks](#browser-checks) in Chromium. |
| Frontend and script checks | Runs ESLint, checks configuration formatting and new frontend files on PRs, runs Node tests, builds React, runs Python unit tests and validates workflows with actionlint. |
| Quick start | Runs the two documented development commands against fresh Compose MySQL, checks demo credentials and loads the storefront and catalog API. |
| Security hygiene | Scans Git history with Gitleaks and reports vulnerable NuGet packages, including transitive dependencies. Findings fail the job. See [security reporting](../../SECURITY.md). |

All six jobs fail the workflow on error. Which checks block a merge depends on the GitHub rules for the target branch. Use the [team review process](../../CONTRIBUTING.md) and check the current rules in GitHub.

## Browser checks

CI runs the following scripts sequentially. Start with the first failing step in the Actions log. A later skipped step has no test result.

| Script | Scope |
| --- | --- |
| [Catalog](../../scripts/verify_catalog_browser.py) | Seeded API, product sections, empty states and recovery |
| [Purchasing](../../scripts/verify_purchasing_browser.py) | Guest cart, checkout, invoice screen, protected PDF, SMTP attachment, delivery and retry safety |
| [Admin](../../scripts/verify_admin_browser.py) | Manager panels, permissions and moderation |
| [Product fields](../../scripts/verify_product_fields_browser.py) | Catalog form through to customer product details |
| [Returns](../../scripts/verify_returns_browser.py) | Wishlist discounts, partial refunds, email, stock, purchase prices, profit and the 30-day window |
| [Invoices](../../scripts/verify_invoices_browser.py) | Date filters, viewing and downloading PDFs |
| [Support](../../scripts/verify_support_browser.py) | Guest and customer conversations, claims, reconnects and attachments |
| [Reviews](../../scripts/verify_reviews_browser.py) | Delivered-only reviews, rating visibility and moderation |
| [Catalog rules](../../scripts/verify_catalog_rules_browser.py) | Search, sorting, counts, pagination and sold-out products |
| [Profile](../../scripts/verify_profile_browser.py) | Customer profile and checkout redirect |
| [Responsive layout](../../scripts/verify_responsive_browser.py) | Overflow at 375, 768, 1024 and 1280px, keyboard focus at 375 and 1280px, theme and contrast |
| [Roles](../../scripts/verify_roles_browser.py) | Guest and four roles across protected pages, manager sections and APIs |

The Actions step **Verify that no route scrolls sideways** also checks keyboard focus, theme and contrast. Read the summary at the end of the step to distinguish the failures.

## Run checks locally

Start with the [quick tests](../../README.md#test-locally). Configure a [disposable MySQL database](../development/local-development.md#real-mysql-integration-tests) before running integration tests. The fixture deletes rows. CI uses MySQL 8.4.13 and a local database named `onlinestore_tests`.

For the browser suite, publish and start the application with an isolated database and full demo seed. Use a virtual environment for Python packages. From the repository root, run a basic check with the server on port 5200.

```sh
python3 -m pip install -r scripts/requirements-browser.txt
python3 -m playwright install chromium
python3 scripts/verify_catalog_browser.py --expect-seeded
python3 scripts/verify_responsive_browser.py
```

The responsive and role checks read the generated demo account file. Pass `--accounts-file` when using a separate release profile. For the full run, use the commands and environment in the [browser job](../../.github/workflows/ci.yml). Some scenarios require the operator assembly, Docker container or explicit disposable database flag. They change stock, create accounts and submit orders.

CI routes email to Mailpit on SMTP port 1025 and API port 8025. See [customer email verification](customer-email.md) for the separate inbox check.

## Repository settings

The recommended settings for `main` require a PR, one approval, up-to-date branches and all six checks above. Block force pushes and deletion of `main`. Check the ruleset in GitHub before assuming these settings are enforced.
