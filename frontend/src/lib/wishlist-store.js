import { fetchWishlist, WISHLIST_CHANGED_EVENT } from "./wishlist-api.js";

// One wishlist request per page for the signed-in customer (SCRUM-184). The header's count and every heart on the page
// (30 product cards, or the product page's heart) read the same request instead of asking once each.
//   load(key)                 the last list of this account, or a new request when there is none or it went stale;
//   load(key, { fresh: true }) the header's call on every page: a new request unless one started under shareMs ago,
//                             so the header and the cards of the same page share one;
//   subscribe(fn)             fn({ key, items }) after every successful request (the header and the hearts follow it);
//   invalidate()              on wishlist-changed: the list is stale, and one new request goes out if anyone listens.
// `key` is the account id, so a login or logout never reuses another account's list. A failed request is forgotten, so
// the next load asks again.

/** A request that started less than this long ago is shared by a fresh load (milliseconds). */
export const WISHLIST_SHARE_MS = 2000;

export function createWishlistStore({ request = fetchWishlist, now = () => Date.now(), target = globalThis.window } = {}) {
  let entry = null; // { key, promise, startedAt, stale }
  const listeners = new Set();

  function start(key) {
    const promise = request();
    const current = { key, promise, startedAt: now(), stale: false };
    entry = current;
    promise.then(
      items => { for (const listener of [...listeners]) listener({ key, items }); },
      () => { if (entry === current) entry = null; }
    );
    return promise;
  }

  const store = {
    load(key, { fresh = false } = {}) {
      const usable = entry && entry.key === key && !entry.stale
        && (!fresh || now() - entry.startedAt < WISHLIST_SHARE_MS);
      return usable ? entry.promise : start(key);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    invalidate() {
      if (!entry) return;
      entry.stale = true;
      if (listeners.size > 0) start(entry.key).catch(() => {});
    },
    /** Drops the list (tests, and nothing else needs it). */
    reset() {
      entry = null;
      listeners.clear();
    }
  };
  target?.addEventListener?.(WISHLIST_CHANGED_EVENT, () => store.invalidate());
  return store;
}

let shared = null;

/** The page's one store, made on first use. */
export function wishlistStore() {
  shared ??= createWishlistStore();
  return shared;
}

/** Whether the product is in the list of wishlist items. */
export function isSaved(items, productId) {
  return Array.isArray(items) && items.some(item => item.productId === productId);
}
