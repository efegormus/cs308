import { useRef } from "react";
import { Link, useLocation } from "react-router";
import { useWishlistHeart } from "../hooks/useWishlistHeart.js";
import { loginHref } from "../lib/auth-utils.js";
import { productMotionVars } from "../lib/product-motion.js";
import { heartLabel } from "../lib/wishlist-heart.js";
import HeartIcon from "./HeartIcon.jsx";

// The heart on a product card's picture (SCRUM-184): top right of .product-media, a 40px round button on a see-through
// dark disc inside a 44px touch target, filled with --heart when the product is saved. It does what the product page's
// heart does (useWishlistHeart): a customer saves or removes and the saved heart flies to the header; a guest gets the
// login note under the heart for about 3.6 seconds. Staff have no wishlist, so their cards have no heart.
// The note and an error sit in the picture frame (position: absolute, not fixed, since the card moves on hover), so the
// card keeps its height.
export default function ProductCardHeart({ product }) {
  const location = useLocation();
  const button = useRef(null);
  const { role, saved, busy, disabled, error, sessionExpired, announcement, note, toggle, endNote, clearError } =
    useWishlistHeart(product.id);
  if (role === "staff") return null;

  const fadeOut = clear => event => { if (event.target === event.currentTarget) clear(); };
  return (
    <div className="card-heart" style={productMotionVars()}>
      <button ref={button} type="button" className="card-heart-button" aria-label={heartLabel(product.name, saved === true)}
        aria-pressed={saved === true} aria-busy={busy || undefined} disabled={disabled}
        onClick={() => toggle(button.current?.querySelector("svg"))}>
        <HeartIcon size={22} />
      </button>
      {note > 0 && (
        <p key={note} className="card-heart-note" role="status" onAnimationEnd={fadeOut(endNote)}>
          <Link to={loginHref(location)}>Log in with a customer account</Link> to use a wishlist.
        </p>
      )}
      {error && (
        <p className="card-heart-note card-heart-error" role="alert" onAnimationEnd={fadeOut(clearError)}>
          {error}{sessionExpired && <> <Link to={loginHref(location)}>Log in</Link></>}
        </p>
      )}
      <p className="ui-visually-hidden" role="status">{announcement}</p>
    </div>
  );
}
