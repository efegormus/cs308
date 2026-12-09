import { useEffect, useState } from "react";
import { wishlistStore } from "../lib/wishlist-store.js";

// The number of products in the signed-in customer's wishlist, for the header's wishlist link (SCRUM-196). It follows
// useCartCount: it loads again when refreshKey changes (the header passes the page and the account) and after every
// add or remove on any page. null means "unknown": loading, disabled (guests and staff) or failed. A failure is never
// shown as an error; the wishlist page itself reports wishlist problems.
// SCRUM-184: the request is the page's shared one (lib/wishlist-store.js), so the hearts of the page's product cards
// ask nothing more; accountKey keeps one account's list from another's.
export function useWishlistCount(enabled, refreshKey, accountKey = "customer") {
  const [count, setCount] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setCount(null);
      return undefined;
    }
    const store = wishlistStore();
    let live = true;
    // After a change on any page the store asks once more and tells every listener.
    const stop = store.subscribe(({ key, items }) => { if (live && key === accountKey) setCount(items.length); });
    store.load(accountKey, { fresh: true })
      .then(items => { if (live) setCount(items.length); })
      .catch(() => { if (live) setCount(null); });
    return () => {
      live = false;
      stop();
    };
  }, [enabled, refreshKey, accountKey]);

  return count;
}
