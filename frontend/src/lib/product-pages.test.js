import test from "node:test";
import assert from "node:assert/strict";
import { fetchRemainingPages, matchesProductSearch, partialListNote } from "./product-pages.js";

// Three pages of two products: ids 1-2, 3-4, 5-6.
const pages = { 2: { products: [{ id: 3 }, { id: 4 }], nextAfterId: 4 }, 4: { products: [{ id: 5 }, { id: 6 }], nextAfterId: null } };

test("fetchRemainingPages reads every page after the cursor and ends with a null cursor (SCRUM-222)", async () => {
  const asked = [];
  const result = await fetchRemainingPages(async afterId => { asked.push(afterId); return pages[afterId]; }, 2);
  assert.deepEqual(asked, [2, 4]);
  assert.deepEqual(result.products.map(product => product.id), [3, 4, 5, 6]);
  assert.equal(result.nextAfterId, null);
});

test("fetchRemainingPages stops at the page limit and returns where to continue", async () => {
  const result = await fetchRemainingPages(async afterId => pages[afterId], 2, 1);
  assert.deepEqual(result.products.map(product => product.id), [3, 4]);
  assert.equal(result.nextAfterId, 4);
});

test("fetchRemainingPages reads nothing when the list is already complete", async () => {
  const result = await fetchRemainingPages(async () => assert.fail("no request expected"), null);
  assert.deepEqual(result, { products: [], nextAfterId: null });
});

test("matchesProductSearch looks at name, model and SKU without case", () => {
  const product = { name: "iPhone 16", model: "A3287", sku: "APL-IP16" };
  assert.equal(matchesProductSearch(product, ""), true);
  assert.equal(matchesProductSearch(product, "  iphone "), true);
  assert.equal(matchesProductSearch(product, "a3287"), true);
  assert.equal(matchesProductSearch(product, "apl-ip"), true);
  assert.equal(matchesProductSearch(product, "galaxy"), false);
});

test("partialListNote speaks only while a filtered list still has unloaded products", () => {
  assert.match(partialListNote(50, true), /Load more products/);
  assert.equal(partialListNote(null, true), null);
  assert.equal(partialListNote(50, false), null);
});
