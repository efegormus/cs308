# Catalog integration

The [React catalog](../../frontend/README.md#the-product-list) reads categories, brands
and paged product results from the same origin. The [catalog API](../api/catalog.md)
also supports the unpaged product list and the compatibility endpoint `/api/catalog`.

The home page and the header's Categories panel link to `/products?categoryId=<id>`, which
filters the product list to that category (older `/products#category-<id>` links
are turned into the same filter), using the real category IDs; no sample inventory is
embedded in the page. The React app is served by ASP.NET Core from the same origin,
so no configurable external API host or CORS allowance is needed.

The page has loading/empty/error/retry states, a 15-second request timeout, and
clears partial results if either request fails. If concurrent category changes
make the two responses inconsistent, it offers a retry instead of losing products
silently. Prices use TRY, out-of-stock products stay visible, React escapes text,
and invalid/missing images have fallbacks. See the [cart contract](../api/cart.md) for mutations.

## Reproduce verification

Apply migrations, seed and start the backend using the
[local setup](../development/local-development.md). `python3 scripts/dev.py check` verifies the
real database-backed APIs. For focused browser integration verification:

```sh
python3 -m venv .local/browser-venv
.local/browser-venv/bin/pip install -r scripts/requirements-browser.txt
.local/browser-venv/bin/playwright install chromium
.local/browser-venv/bin/python scripts/verify_catalog_browser.py --expect-seeded
```

Alternatively pass `--browser-executable` pointing to an installed Chrome binary.
The first part runs with **no mocked responses**: it checks live categories and
products, category navigation, per-category cards, sold-out stock and mobile
overflow. `--expect-seeded` additionally requires at least 20 categories and 55 products. See [demo data](../development/demo-data.md) for exact fixture counts.
Omit that flag when testing a database containing other inventory.

Only the later sections intercept HTTP responses to exercise loading, empty,
partial 503, malformed data, network failure, retry, safe rendering and image
fallback cases. These cases do not modify the database. See the [smoke test](smoke-test.md) for the full flow.
