import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { loginHref } from "../lib/auth-utils.js";
import { flyTo, holdBadge } from "../lib/fly.js";
import { PRODUCT_MOTION } from "../lib/product-motion.js";
import { addWishlistItem, fetchWishlist, removeWishlistItem, WishlistError } from "../lib/wishlist-api.js";

// The heart next to "Add to cart" (SCRUM-185): a square icon button that saves the product to the wishlist or takes it
// out again (aria-pressed). A guest's click shows a short note with a login link under the heart, which fades after
// about 3.6 seconds (PRODUCT_MOTION.noteLife) and leaves the page; it pauses while hovered or focused. Staff see the
// sentence they saw before. When a customer saves, a copy of the heart flies to the header's wishlist icon and the
// count bubble bumps when it lands; a failed request stops the flight and shows the error as before.
function Heart() {
  return (
    <svg className="wishlist-heart" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" stroke="currentColor"
        strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

// The flying copy leaves the button's styles behind, so it gets the saved heart's color and fill itself.
function heartCopy(icon) {
  const copy = icon.cloneNode(true);
  copy.setAttribute("fill", "currentColor");
  copy.style.color = "var(--heart)";
  return copy;
}

export default function WishlistButton({ productId }) {
  const { account, authReady, csrfToken, expireSession } = useAuth();
  const location = useLocation();
  const isCustomer = account?.role === "Customer";
  const [saved, setSaved] = useState(null); // null while unknown
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [note, setNote] = useState(0); // > 0: the guest note is shown; a new number restarts it
  const button = useRef(null);

  // Whether this product is already on the customer's wishlist, so the heart starts filled.
  useEffect(() => {
    if (!isCustomer) return undefined;
    const controller = new AbortController();
    fetchWishlist({ signal: controller.signal })
      .then(items => setSaved(items.some(item => item.productId === productId)))
      .catch(() => { if (!controller.signal.aborted) setSaved(false); });
    return () => controller.abort();
  }, [isCustomer, productId, account?.id]);

  async function toggle() {
    if (!account) { setNote(value => value + 1); return; }
    if (busy || saved === null) return;
    const adding = !saved;
    setBusy(true);
    setError("");
    setSessionExpired(false);
    setAnnouncement("");
    const icon = button.current?.querySelector("svg");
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
      const expired = requestError instanceof WishlistError && requestError.status === 401;
      setSessionExpired(expired);
      if (expired) expireSession();
      setError(expired
        ? "Your session expired. Log in again to save this product."
        : requestError instanceof WishlistError && requestError.status === 403
          ? "A customer account is required to use a wishlist."
          : "We couldn't update your wishlist. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (authReady && account && !isCustomer) {
    return <p className="wishlist-staff">A customer account is required to use a wishlist.</p>;
  }

  return (
    <div className="wishlist-action">
      <button ref={button} type="button" className="wishlist-toggle" aria-label="Save to wishlist"
        aria-pressed={saved === true} aria-busy={busy || undefined}
        disabled={!authReady || (isCustomer && saved === null) || busy} onClick={toggle}>
        <Heart />
      </button>
      {note > 0 && (
        <p key={note} className="wishlist-login" role="status" onAnimationEnd={event => {
          if (event.target === event.currentTarget) setNote(0);
        }}>
          <Link to={loginHref(location)}>Log in with a customer account</Link> to use a wishlist.
        </p>
      )}
      <p className="ui-visually-hidden" role="status">{announcement}</p>
      {error && <p className="wishlist-error" role="alert">{error}{sessionExpired && <> <Link to={loginHref(location)}>Log in</Link></>}</p>}
    </div>
  );
}
