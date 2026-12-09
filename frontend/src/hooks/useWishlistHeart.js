import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { flyTo, holdBadge } from "../lib/fly.js";
import { PRODUCT_MOTION } from "../lib/product-motion.js";
import { addWishlistItem, removeWishlistItem, WishlistError } from "../lib/wishlist-api.js";
import { heartDisabled, heartRole, wishlistErrorText } from "../lib/wishlist-heart.js";
import { isSaved, wishlistStore } from "../lib/wishlist-store.js";

// The wishlist heart's behaviour (SCRUM-185, shared with the product card in SCRUM-184). A customer's heart starts
// filled when the product is on the wishlist (one shared request per page, lib/wishlist-store.js) and saves or removes
// it on a press; a save flies a copy of the heart to the header's wishlist icon, whose bubble bumps when it lands, and a
// failed request stops the flight and shows the error. A guest's press shows the login note (`note` > 0; a new number
// restarts it). The components draw the heart; this hook holds what it does.

// The flying copy leaves the button's styles behind, so it gets the saved heart's color and fill itself.
function heartCopy(icon) {
  const copy = icon.cloneNode(true);
  copy.setAttribute("fill", "currentColor");
  copy.style.color = "var(--heart)";
  return copy;
}

export function useWishlistHeart(productId) {
  const { account, authReady, csrfToken, expireSession } = useAuth();
  const role = heartRole(account, authReady);
  const customerKey = account?.role === "Customer" ? account.id ?? "customer" : null;
  const [saved, setSaved] = useState(null); // null while unknown
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [note, setNote] = useState(0);

  useEffect(() => {
    if (customerKey === null) return undefined;
    const store = wishlistStore();
    let live = true;
    const stop = store.subscribe(({ key, items }) => { if (live && key === customerKey) setSaved(isSaved(items, productId)); });
    store.load(customerKey)
      .then(items => { if (live) setSaved(isSaved(items, productId)); })
      .catch(() => { if (live) setSaved(false); });
    return () => {
      live = false;
      stop();
    };
  }, [customerKey, productId]);

  /** `icon` is the heart's svg, the start of the flight. */
  async function toggle(icon) {
    if (!account) {
      setNote(value => value + 1);
      return;
    }
    if (busy || saved === null) return;
    const adding = !saved;
    setBusy(true);
    setError("");
    setSessionExpired(false);
    setAnnouncement("");
    const flight = adding && icon
      ? flyTo({ badge: "wishlist", fromRect: icon.getBoundingClientRect(), copy: heartCopy(icon), duration: PRODUCT_MOTION.heartFlight })
      : null;
    // While the heart flies, the header waits for it before bumping the count (without a flight it bumps on the change).
    const release = flight ? holdBadge("wishlist") : null;
    try {
      const token = await csrfToken();
      await (adding ? addWishlistItem(productId, token) : removeWishlistItem(productId, token));
      setSaved(adding);
      setAnnouncement(adding ? "Saved to your wishlist." : "Removed from your wishlist.");
      if (flight) void flight.landed.then(() => release(true));
    } catch (requestError) {
      flight?.cancel();
      release?.(false);
      const status = requestError instanceof WishlistError ? requestError.status : undefined;
      setSessionExpired(status === 401);
      if (status === 401) expireSession();
      setError(wishlistErrorText(status));
    } finally {
      setBusy(false);
    }
  }

  return {
    role, saved, busy, error, sessionExpired, announcement, note, toggle,
    disabled: heartDisabled({ role, saved, busy }),
    endNote: () => setNote(0),
    clearError: () => setError("")
  };
}
