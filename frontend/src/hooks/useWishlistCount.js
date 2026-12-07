import { useEffect, useState } from "react";
import { fetchWishlist, WISHLIST_CHANGED_EVENT } from "../lib/wishlist-api.js";

// The number of products in the signed-in customer's wishlist, for the header's wishlist link (SCRUM-196). It follows
// useCartCount: it loads again when refreshKey changes (the header passes the page and the account) and after every
// add or remove on any page. null means "unknown": loading, disabled (guests and staff) or failed. A failure is never
// shown as an error; the wishlist page itself reports wishlist problems.
export function useWishlistCount(enabled, refreshKey) {
  const [count, setCount] = useState(null);
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    const onChange = () => setChanges(value => value + 1);
    window.addEventListener(WISHLIST_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(WISHLIST_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setCount(null);
      return undefined;
    }
    const controller = new AbortController();
    fetchWishlist({ signal: controller.signal })
      .then(items => setCount(items.length))
      .catch(() => { if (!controller.signal.aborted) setCount(null); });
    return () => controller.abort();
  }, [enabled, refreshKey, changes]);

  return count;
}
