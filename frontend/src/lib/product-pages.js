// SCRUM-222: the product manager's lists come 50 products a page (GET /api/manage/products?afterId=). A filter or a
// search only sees the pages already loaded, so "Low stock only" and the search box load the rest first. Pure, so Node
// can test it with a fake fetchPage.

// At most this many extra pages are read at once (50 each). The shop has a few hundred products at most; if there are
// more, the "Load more products" button stays and the screen says that not every product was checked.
export const MAX_EXTRA_PAGES = 20;

/**
 * Reads the pages after afterId with fetchPage(afterId) -> { products, nextAfterId } until there are none left or
 * maxPages were read. Returns every product read and the cursor to continue from (null when the list is complete).
 */
export async function fetchRemainingPages(fetchPage, afterId, maxPages = MAX_EXTRA_PAGES) {
  const products = [];
  let next = afterId;
  for (let page = 0; next !== null && page < maxPages; page += 1) {
    const result = await fetchPage(next);
    products.push(...result.products);
    next = result.nextAfterId;
  }
  return { products, nextAfterId: next };
}

/** True when the product's name, model or SKU contains the search text (case does not matter; blank matches all). */
export function matchesProductSearch(product, search) {
  const term = String(search ?? "").trim().toLowerCase();
  return !term || [product.name, product.model, product.sku].some(value => String(value ?? "").toLowerCase().includes(term));
}

/** The note under a filtered list while some products are still not loaded, or null when every product was checked. */
export function partialListNote(cursor, filtering) {
  return filtering && cursor !== null ? "Not every product was checked yet. Load more products to see the rest." : null;
}
