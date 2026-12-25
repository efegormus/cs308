# Catalog search, sorting, counts and out-of-stock rules (SCRUM-263)

`scripts/verify_catalog_rules_browser.py` checks requirements 1, 3 and 7 against a disposable server with nothing mocked.
Unlike `verify_catalog_browser.py`, which reads whatever is seeded, it adds its own data through the product manager's API
and compares the real API and the real catalog screen with an order and counts worked out by hand:

- a parent category with a child, and an empty category;
- six products with known prices (two with the same price), one word that is only in three descriptions, one product with
  no stock and one that sells out after a customer put it in the cart;
- real purchases for popularity (3, 2 and 1 units) and a cancelled order that must add nothing.

```sh
python3 scripts/verify_catalog_rules_browser.py --url http://127.0.0.1:5200 --operator-assembly /path/to/published/OnlineStore.dll
```

Never run it against the demonstration database. CI runs it in the `Browser end-to-end` job.

## What it proves

| Rule | Checked |
| --- | --- |
| Search | Name and description-only words are found, in any letter case; `%` and `_` are plain text; a blank search is no search; the product without stock stays listed. |
| Price order | Ascending and descending, with equal prices in name order. |
| Popularity | Units sold, highest first, with ties by name and the reverse for ascending. A cancelled order adds nothing. |
| Category, filters, paging | A parent includes its child, an empty category lists nothing, the price range, search and the In stock flag keep the same order, and pages join into one list with the right total and page count. |
| Out of stock | The cart refuses a product without stock and a quantity above the stock (409). A product that sold out after it was added is refused at checkout and no stock changes. |
| Screen | The result count, each section's count (`Showing 3 of 4 products`), the sidebar count including the child, the per-section sort menu against the API order, the disabled `Out of stock` button, a chosen empty category that stays in the sidebar, and no sideways scrolling. |

## What it does not cover

- Refunds taking units off the popularity count (in the catalog contract) are not repeated here; they are part of the return flow.
- "In stock only" is a screen filter on the `inStock` flag; the API has no such parameter, so the API check uses the flag.
- Keyboard and screen reader checks of these pages belong to SCRUM-252.
