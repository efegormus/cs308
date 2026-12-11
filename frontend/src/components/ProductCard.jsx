import Price from "./Price.jsx";
import { useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { addCartItem } from "../lib/cart-api.js";
import { addToCartError, withCsrfRetry } from "../lib/add-to-cart.js";
import { bumpBadge, flyPicture, holdBadge } from "../lib/fly.js";
import { productImageUrls, ratingSummary, specRow, stockPill } from "../lib/product-display.js";
import { discountPercent } from "../lib/pricing.js";
import { startProductTransition } from "../lib/product-transition.js";
import { canUseCart } from "../lib/role-routes.js";
import { starRow } from "../lib/stars.js";
import Badge from "./ui/Badge.jsx";
import Button from "./ui/Button.jsx";
import Card from "./ui/Card.jsx";
import ProductCardHeart from "./ProductCardHeart.jsx";
import "../styles/product-transition.css";

// One product in a category grid (DESIGN.md, Product card on /products). The list item is part of the card, so it
// can sit directly in a <ul>. Top to bottom: 1:1 image, name, spec row, price, stock status, then the actions.
// Out-of-stock products are shown and found by search too (requirement 7), but their button is disabled; the server
// checks the stock again. The card shows the stock status only; the product page shows the count (requirement 3).
// showDiscount puts a "−20%" badge on the image corner, as in the home page's Deals (SCRUM-143).
// A product with more than one picture gets up to four small thumbnails under the image; pointing at one or
// choosing it shows that picture in the card.
// SCRUM-184: a wishlist heart sits on the picture's top right (ProductCardHeart). "Add to cart" flies a 48px copy of
// the picture to the header's cart, as on the product page. The title link carries the product and the picture shown
// (Link state), so the product page draws at once, and a plain click moves there with a view transition in which this
// picture grows into the page's picture (lib/product-transition.js). The name is never on the card for good.
export default function ProductCard({ product, showDiscount = false, showThumbnails = true }) {
  const { account, csrfToken, refreshCsrf } = useAuth();
  const nameId = useId();
  const [imageFailed, setImageFailed] = useState(false);
  const [shownImage, setShownImage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const picture = useRef(null);
  const actions = useRef(null);
  const images = productImageUrls(product.imageUrl, product.imageUrls, 4);
  const imageUrl = images[Math.min(shownImage, images.length - 1)] ?? null;
  const spec = specRow(product);
  const stock = stockPill(product.stockQuantity);
  const rating = ratingSummary(product);
  const percent = showDiscount ? discountPercent(product.price, product.listPrice) : null;
  // The cart API answers 403 to staff, so they get no cart button (the header hides their cart the same way).
  const showCart = canUseCart(account?.role ?? null);

  const href = `/product?id=${product.id}`;
  const linkState = { product, shownImage };
  function openProduct(event) {
    startProductTransition({ event, id: product.id, picture: picture.current,
      navigate: () => navigate(href, { state: linkState }) });
  }

  function showImage(index) {
    setShownImage(index);
    setImageFailed(false);
  }

  async function add() {
    setBusy(true);
    setAdded(false);
    setError(null);
    const flight = flyPicture({ picture: picture.current, button: actions.current });
    const release = flight ? holdBadge("cart") : null;
    try {
      // One unit. The header's cart count follows through the cart-changed event that addCartItem sends.
      await withCsrfRetry(token => addCartItem(product.id, 1, token), csrfToken, refreshCsrf);
      setAdded(true);
      // The cart bubble bumps once, when the copy lands (or at once when nothing flies).
      if (flight) void flight.landed.then(() => release(true));
      else bumpBadge("cart");
    } catch (failure) {
      flight?.cancel();
      release?.(false);
      setError(addToCartError(failure?.status));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li>
      <Card as="article" className="product-card">
        {/* SCRUM-176: the image frame holds the sale badge on its corner. The placeholder has an icon and the same text. */}
        <div className="product-media">
          {imageUrl && !imageFailed ? (
            <img ref={picture} className="product-image" src={imageUrl} alt={product.name} loading="lazy"
              onError={() => setImageFailed(true)} />
          ) : (
            <div ref={picture} className="image-placeholder">
              <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" focusable="false">
                <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="9" cy="10" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M4 18l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
              <span>No image available</span>
            </div>
          )}
          {percent !== null && (
            <Badge className="product-card-badge">
              <span aria-hidden="true">−{percent}%</span>
              <span className="ui-visually-hidden">{percent} percent off</span>
            </Badge>
          )}
          <ProductCardHeart product={product} />
        </div>
        {showThumbnails && images.length > 1 && (
          <div className="product-card-thumbs">
            {images.map((url, index) => (
              <button key={url} type="button" className="product-card-thumb" aria-pressed={index === shownImage}
                aria-label={`Show picture ${index + 1} of ${images.length} of ${product.name}`}
                onMouseEnter={() => showImage(index)} onClick={() => showImage(index)}>
                <img src={url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
        <h3 id={nameId}><Link to={href} state={linkState} onClick={openProduct}>{product.name}</Link></h3>
        {spec && (
          <p className={`product-spec ${spec.kind === "brand" ? "product-brand" : "product-description"}`}>{spec.text}</p>
        )}
        {rating && <p className={rating.rated ? "product-rating" : "product-rating product-rating--none"}>
          {rating.rated && <span className="review-stars" aria-hidden="true">{starRow(rating.average)}</span>}
          <span aria-hidden={rating.rated ? "true" : undefined}>{rating.text}</span>
          {rating.rated && <span className="ui-visually-hidden">{rating.label}</span>}
        </p>}
        <p className="price"><Price price={product.price} listPrice={product.listPrice} /></p>
        <p className={`stock stock--${stock.tone}${stock.inStock ? "" : " out-of-stock"}`}>{stock.text}</p>
        {added && (
          <p role="status" className="product-card-message">
            Added to your cart. <Link to="/cart">View cart</Link>
          </p>
        )}
        {error && <p role="alert" className="product-card-message product-card-error">{error}</p>}
        <div ref={actions} className="product-card-actions">
          {showCart && (stock.inStock ? (
            <Button onClick={add} disabled={busy} aria-describedby={nameId}>{busy ? "Adding…" : "Add to cart"}</Button>
          ) : (
            <Button unavailable aria-describedby={nameId}>Out of stock</Button>
          ))}
        </div>
      </Card>
    </li>
  );
}
