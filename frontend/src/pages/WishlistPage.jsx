import Price from "../components/Price.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import { EmptyState, ErrorState, SkeletonState } from "../components/RequestStates.js";
import { loginHref } from "../lib/auth-utils.js";
import { discountPercent } from "../lib/pricing.js";
import { formatPrice, safeImageUrl } from "../lib/product-display.js";
import { focusIndexAfterRemoval } from "../lib/wishlist-focus.js";
import { fetchWishlist, removeWishlistItem, WishlistError } from "../lib/wishlist-api.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/request-states.css";
import "../styles/products.css";
import "../styles/wishlist.css";
import Card from "../components/ui/Card.jsx";

function WishlistContents() {
  const { csrfToken } = useAuth();
  const location = useLocation();
  const request = useRequest();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [writeError, setWriteError] = useState(null);
  const grid = useRef(null);
  const focusAfter = useRef(null); // The index the removed card had, until the focus has been moved.
  useSessionExpiry(request.error, writeError);

  const load = useCallback(async () => {
    const result = await request.run(({ signal }) => fetchWishlist({ signal }), { validate: Array.isArray });
    if (result.status === "success") {
      setItems(result.data);
      setLoaded(true);
    } else if (result.status === "error" && [401, 403].includes(result.error.status)) {
      setItems([]);
      setLoaded(false);
    }
  }, [request.run]);

  useEffect(() => { void load(); return request.cancel; }, [load, request.cancel]);

  // After a removal the focus goes to the next card's Remove button, or to the heading when the list is empty.
  useEffect(() => {
    if (focusAfter.current === null) return;
    const index = focusIndexAfterRemoval(items.length, focusAfter.current);
    focusAfter.current = null;
    const target = index < 0 ? document.querySelector(".wishlist-page h1") : grid.current?.querySelectorAll(".wishlist-remove")[index];
    if (index < 0) target?.setAttribute("tabindex", "-1");
    target?.focus();
  }, [items]);

  async function remove(productId) {
    const removedIndex = items.findIndex(item => item.productId === productId);
    setRemovingId(productId);
    setWriteError(null);
    try {
      await removeWishlistItem(productId, await csrfToken());
      focusAfter.current = removedIndex;
      setItems(previous => previous.filter(item => item.productId !== productId));
    } catch (error) {
      setWriteError({
        status: error instanceof WishlistError ? error.status : undefined,
        message: error instanceof WishlistError && error.status === 401
          ? "Your session expired. Log in again to manage your wishlist."
          : "We couldn't remove this product. Please try again."
      });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <>
      {request.status === "loading" && items.length === 0 && <SkeletonState label="Loading your wishlist…" />}
      <ErrorState error={request.error} onRetry={load} />
      {writeError && <p role="alert">{writeError.message}
        {writeError.status === 401 && <> <Link to={loginHref(location)}>Log in</Link></>}
      </p>}
      {loaded && items.length === 0 && (
        <EmptyState icon="♡" title="Your wishlist is empty" action={<Link className="ui-button" to="/products">Browse products</Link>}>
          Save products with the heart on a product page and they wait for you here.
        </EmptyState>
      )}
      <ul ref={grid} className="wishlist-grid" aria-busy={request.status === "loading"}>
        {items.map(({ productId, product }) => {
          const image = safeImageUrl(product.imageUrl);
          const percent = discountPercent(product.price, product.listPrice);
          const removing = removingId === productId;
          return (
            <li key={productId}>
              <Card as="article" className="wishlist-card">
                <div className="wishlist-media">
                  {image ? <img src={image} alt={product.name} loading="lazy" /> : <div className="image-placeholder">No image available</div>}
                  <button type="button" className={removing ? "wishlist-remove is-removing" : "wishlist-remove"} disabled={removingId !== null} onClick={() => remove(productId)}
                    aria-label={removing ? `Removing ${product.name}…` : `Remove ${product.name} from wishlist`}>
                    <span aria-hidden="true">{removing ? "…" : "✕"}</span>
                  </button>
                </div>
                <h2><Link to={`/product?id=${product.id}`}>{product.name}</Link></h2>
                {(product.brandName || percent) && <p className="wishlist-brand">
                  {product.brandName}
                  {percent && <span className="wishlist-off" aria-label={`${percent} percent off`}>−{percent}%</span>}
                </p>}
                <p className="price"><Price price={product.price} listPrice={product.listPrice} /></p>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function WishlistPage() {
  return (
    <div className="route-page catalog-page wishlist-page">
      <title>My wishlist | Siesta</title>
      <main id="main-content">
        <h1>My wishlist</h1>
        <PurchaseAccess role="Customer" heading="h2">{account => <WishlistContents key={account.id} />}</PurchaseAccess>
      </main>
    </div>
  );
}
