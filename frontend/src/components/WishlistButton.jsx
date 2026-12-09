import { useRef } from "react";
import { Link, useLocation } from "react-router";
import { useWishlistHeart } from "../hooks/useWishlistHeart.js";
import { loginHref } from "../lib/auth-utils.js";
import HeartIcon from "./HeartIcon.jsx";

// The heart next to "Add to cart" (SCRUM-185): a square icon button that saves the product to the wishlist or takes it
// out again (aria-pressed). A guest's click shows a short note with a login link under the heart, which fades after
// about 3.6 seconds (PRODUCT_MOTION.noteLife) and leaves the page; it pauses while hovered or focused. Staff see the
// sentence they saw before. What a press does (the shared request, the flight, the errors) is useWishlistHeart, which
// the product card's heart uses too (SCRUM-184).
export default function WishlistButton({ productId }) {
  const location = useLocation();
  const button = useRef(null);
  const { role, saved, busy, disabled, error, sessionExpired, announcement, note, toggle, endNote } = useWishlistHeart(productId);

  if (role === "staff") {
    return <p className="wishlist-staff">A customer account is required to use a wishlist.</p>;
  }

  return (
    <div className="wishlist-action">
      <button ref={button} type="button" className="wishlist-toggle" aria-label="Save to wishlist"
        aria-pressed={saved === true} aria-busy={busy || undefined}
        disabled={disabled} onClick={() => toggle(button.current?.querySelector("svg"))}>
        <HeartIcon />
      </button>
      {note > 0 && (
        <p key={note} className="wishlist-login" role="status" onAnimationEnd={event => {
          if (event.target === event.currentTarget) endNote();
        }}>
          <Link to={loginHref(location)}>Log in with a customer account</Link> to use a wishlist.
        </p>
      )}
      <p className="ui-visually-hidden" role="status">{announcement}</p>
      {error && <p className="wishlist-error" role="alert">{error}{sessionExpired && <> <Link to={loginHref(location)}>Log in</Link></>}</p>}
    </div>
  );
}
