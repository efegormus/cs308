import assert from "node:assert/strict";
import test from "node:test";
import { WISHLIST_CHANGED_EVENT } from "./wishlist-api.js";
import { createWishlistStore, isSaved, WISHLIST_SHARE_MS } from "./wishlist-store.js";

// SCRUM-184: the page's one wishlist request, shared by the header's count and every heart.
function counted(lists = [[{ productId: 3 }]]) {
  let calls = 0;
  return {
    get calls() { return calls; },
    request: () => {
      const items = lists[Math.min(calls, lists.length - 1)];
      calls += 1;
      return items instanceof Error ? Promise.reject(items) : Promise.resolve(items);
    }
  };
}

test("thirty hearts and the header on one page send one wishlist request", async () => {
  const source = counted();
  const store = createWishlistStore({ request: source.request, now: () => 1000, target: null });
  const header = store.load(7, { fresh: true });
  const cards = Array.from({ length: 30 }, () => store.load(7));
  const lists = await Promise.all([header, ...cards]);
  assert.equal(source.calls, 1);
  assert.ok(lists.every(items => isSaved(items, 3)));
});

test("the cards share the request even when they ask before the header does", async () => {
  const source = counted();
  let clock = 0;
  const store = createWishlistStore({ request: source.request, now: () => clock, target: null });
  await store.load(7, { fresh: true });
  clock = 60_000; // the next page, a minute later: the cards' load reuses the list, the header's fresh load asks once
  await Promise.all([store.load(7), store.load(7), store.load(7, { fresh: true }), store.load(7)]);
  assert.equal(source.calls, 2);
  clock += WISHLIST_SHARE_MS - 1;
  await store.load(7, { fresh: true });
  assert.equal(source.calls, 2, "a fresh load shares a request that started under shareMs ago");
  clock += 1;
  await store.load(7, { fresh: true });
  assert.equal(source.calls, 3);
});

test("another account never gets the list of the one before", async () => {
  const source = counted([[{ productId: 3 }], [{ productId: 9 }]]);
  const store = createWishlistStore({ request: source.request, now: () => 0, target: null });
  assert.ok(isSaved(await store.load(7), 3));
  assert.ok(isSaved(await store.load(8), 9));
  assert.equal(source.calls, 2);
});

test("wishlist-changed sends one new request and tells every listener", async () => {
  const source = counted([[], [{ productId: 3 }]]);
  const target = new EventTarget();
  const store = createWishlistStore({ request: source.request, now: () => 0, target });
  await store.load(7);
  const heard = [];
  const stops = Array.from({ length: 30 }, (_, index) => store.subscribe(update => heard.push([index, update])));
  target.dispatchEvent(new Event(WISHLIST_CHANGED_EVENT));
  await store.load(7);
  assert.equal(source.calls, 2);
  assert.equal(heard.length, 30);
  assert.ok(heard.every(([, update]) => update.key === 7 && isSaved(update.items, 3)));
  stops.forEach(stop => stop());
});

test("without listeners a change only marks the list stale, and the next load asks again", async () => {
  const source = counted();
  const target = new EventTarget();
  const store = createWishlistStore({ request: source.request, now: () => 0, target });
  await store.load(7);
  target.dispatchEvent(new Event(WISHLIST_CHANGED_EVENT));
  assert.equal(source.calls, 1);
  await store.load(7);
  assert.equal(source.calls, 2);
});

test("a failed request is forgotten, so the next load tries again", async () => {
  const source = counted([new Error("offline"), [{ productId: 3 }]]);
  const store = createWishlistStore({ request: source.request, now: () => 0, target: null });
  await assert.rejects(store.load(7));
  await Promise.resolve();
  assert.ok(isSaved(await store.load(7), 3));
  assert.equal(source.calls, 2);
});

test("isSaved looks the product up by id", () => {
  assert.equal(isSaved([{ productId: 3 }, { productId: 4 }], 4), true);
  assert.equal(isSaved([{ productId: 3 }], 4), false);
  assert.equal(isSaved(null, 4), false);
});
