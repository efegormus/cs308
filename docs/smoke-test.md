# Smoke test: product catalog and the demo flow (SCRUM-55)

A short, repeatable check that the catalog demo works from the database to the screen. It has a 5 minute manual
checklist and the automated scripts that cover the same ground. The scripts are the ones already in `scripts/`; nothing
here is a second test harness. Run everything on a **disposable local database**, never on a shared one: the browser
scripts register accounts and buy real seeded stock.

## Prerequisites

| Need | How |
| --- | --- |
| MySQL 8.4 with the redesigned schema | `python3 scripts/dev.py init`, `database`, `migrate` ([local development](local-development.md)) |
| Seeded demo data (129 products, 4 role accounts) | `dotnet run --project OnlineStore --launch-profile http -- --seed-demo` ([demo data](demo-data.md)) |
| Private encryption keys and credentials | Created by `init`. They stay in `.local/` and are never committed or shown on screen |
| Published React app on the same server | `python3 scripts/dev.py frontend-build`, then `python3 scripts/dev.py run` (port 5200) |
| Browser scripts | Python 3 and `pip install -r scripts/requirements-browser.txt` (Playwright), then `playwright install chromium` |
| Real SQL tests, not skipped ones | Set `ONLINESTORE_TEST_MYSQL` to a local database whose name ends in `_tests` |

A skipped MySQL test is not evidence that the SQL works. The CI job `MySQL integration tests` fails when tests are skipped.

## Manual checklist (about 5 minutes)

Tick each line. A line that fails is a bug: write it down with the page, the steps and a screenshot.

1. `python3 scripts/dev.py check` prints a successful connection to the database.
2. `GET /api/products` answers 200 with the seeded products, and `GET /api/categories` with the category tree.
3. `/products` shows the products in category sections with pictures, prices in TRY and the stock line (In stock or Out of stock).
4. A category link in the sidebar shows only that category and its subcategories. Reloading the page keeps it.
5. Search for a word that is only in a description. The product is found. Search for `zzzz`: the page says
   "No results for “zzzz”." and the hint "Check the spelling, try a shorter or more general word, or clear the filters." The
   × in the header search clears the search. Then set filters that match nothing, for example the category Gaming Monitors,
   a minimum price of 9600 and **In stock only** (the only product above 9600 there is sold out): the page says
   "No products match these filters.", shows a hint and a **Clear filters** button that brings everything back.
6. Tick **In stock only** and straight away apply a minimum price. Both filters stay on (two chips are shown). Use the controls
   one after the other, quickly; do not type the filters into the address. This sequence once lost the first filter on `main`
   (fixed in PR #105), and only the quick sequence shows it.
7. Sort one section by price (both directions) and by popularity. The order of that section changes each time.
8. A sold-out product is listed, marked Out of stock, and its Add to cart button is disabled.
9. A product page shows id, name, model, serial number, description, stock, price, warranty and distributor.
10. Log in as the product manager ([demo data](demo-data.md)): `/manage/catalog` lists the categories and the products, and
   `/manage/stock` lists the products with the low-stock ones first.
11. In the catalog screen add a category and a product in it, then set its stock to 0 on the stock screen. The shop shows it
    as Out of stock and the cart refuses it. Take it off sale: the product page answers "This product could not be found."

## Automated checks

| Command | What it covers |
| --- | --- |
| `python3 scripts/verify_catalog_browser.py --url http://127.0.0.1:5200 --expect-seeded` | The real API and MySQL first (categories, products, search, sort, stock), then the All products page in a browser with controlled error and empty cases |
| `python3 scripts/verify_purchasing_browser.py --url ... --operator-assembly <OnlineStore.dll> --smtp-api-url http://127.0.0.1:8025` | Guest cart, login, declined and successful payment, invoice on screen and PDF, delivery by the product manager, delivered review and its approval |
| `python3 scripts/verify_admin_browser.py --url ... --operator-assembly <OnlineStore.dll>` | The admin panel menus and sections for both managers, the review queue, who may call the moderation API |
| `python3 scripts/verify_profile_browser.py --url ...` | The customer profile page and the checkout redirect |
| `python3 scripts/verify_responsive_browser.py --url ...` | Every route at 375, 768, 1024 and 1280 px wide: no route scrolls sideways |
| `dotnet test cs308.sln` | Backend unit tests and, with `ONLINESTORE_TEST_MYSQL`, the real MySQL tests |
| `npm --prefix frontend test` | Frontend unit tests |

The CI job `Browser end-to-end` runs the five browser scripts in this order on an isolated MySQL and Mailpit pair. A failure
in an earlier script stops the job, so the later scripts do not run. See [CI](ci.md) and [progress demo](progress-demo.md).

## Expected outcome when something fails

| Situation | API | What the visitor sees |
| --- | --- | --- |
| Database unreachable or a query fails | `503` `application/problem+json` with a safe retry message, no connection details or SQL | The products page says "We couldn't load the products. Please try again." and shows a **Try again** button |
| No React build next to the server | API endpoints still work | Storefront routes answer a safe 503 |
| Empty catalog, no filter | `200` with an empty list | "No products available yet. Please check back soon." |
| A search matches nothing | `200` with an empty list | "No results for “…”." and a hint; the × in the header search clears it |
| Filters match nothing, no search | `200` with an empty list | "No products match these filters.", a hint and **Clear filters** |
| A category with no products | `200` with an empty list | "No products available in this category yet." |
| Invalid filter, price range, sort or page typed into the address | `400` `application/problem+json` | The page's own controls do not send such values; the API refuses a hand-made address |
| Unknown or inactive product | `404` | "This product could not be found." |
| Manager route without a session / as another role | `401` / `403` | A guest is sent to the login page; another role does not get the panel |
| Stock set below zero, or a stale stock screen | `400` / `409`, nothing is written | A message under the field; on `409` the row shows the new count |
| Add to cart for a product with no stock | `409` | The button is disabled; a direct API call is refused |

The API status codes are listed in [api-contract-catalog.md](api-contract-catalog.md) section 6 and
[catalog-management.md](catalog-management.md).

## Recording a run

After a run, write down in the Jira card or the pull request: the `main` revision (`git rev-parse --short HEAD`), which
commands you ran, the result of each, and whether the MySQL tests ran without skips. A passing run on one revision says
nothing about the next one.
