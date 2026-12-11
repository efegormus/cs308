import { useCallback, useEffect, useLayoutEffect } from "react";
import { Link, useLocation, useNavigationType, useNavigate, useSearchParams } from "react-router";
import ProductDetail from "../components/ProductDetail.jsx";
import { ErrorState, LoadingState } from "../components/RequestStates.js";
import { fetchProduct } from "../lib/catalog-api.js";
import { cardHandoff, isLoadedProduct, parseProductId } from "../lib/product-detail.js";
import { productPageReady } from "../lib/product-transition.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/request-states.css";
import "../styles/product-detail.css";
import "../styles/product-transition.css";

// The product detail page (SCRUM-110), opened as /product?id=3. It loads GET /api/products/{id}.
// SCRUM-184: a product card's link brings the card's product and the picture it showed (location.state). Then the page
// draws that product at once (the picture, name and price; the rest fills in when the API answers, and the API's product
// replaces it), opens at the top, and tells a waiting view transition that it is drawn. Opened from a URL, it loads as
// before.
export default function ProductPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const id = parseProductId(searchParams.get("id"));
  const handoff = cardHandoff(location.state, id);
  const { status, data, error, run, cancel } = useRequest();

  // fetchProduct returns null for an unknown product. The hook only accepts a non-null result, so it is wrapped.
  const load = useCallback(() => run(
    ({ signal }) => fetchProduct(id, { signal }).then(product => ({ product })),
    { validate: isLoadedProduct }
  ), [id, run]);

  useEffect(() => {
    if (id === null) return undefined;
    void load();
    return cancel;
  }, [id, load, cancel]);

  // Coming from a card the page starts at the top, before it is painted, so the transition's new picture is in view.
  // Back and forward keep the browser's own scroll. (A general scroll reset on every route is SCRUM-211's.)
  const fromCard = handoff !== null && navigationType !== "POP";
  useLayoutEffect(() => {
    if (!fromCard) return;
    window.scrollTo(0, 0);
    productPageReady(id);
  }, [fromCard, id, location.key]);

  const loaded = status === "success" ? data.product : null;
  const product = loaded ?? (status === "error" ? null : handoff?.product ?? null);
  const notFound = id === null || (status === "success" && loaded === null);

  const backPath = product?.categoryId ? `/products?categoryId=${product.categoryId}` : "/products";
  function goBack(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // Router history preserves the previous category, search, sorting and filter parameters.
    // Direct links and new tabs have no in-app predecessor, so use the product's category instead.
    if (Number.isInteger(window.history.state?.idx) && window.history.state.idx > 0) {
      event.preventDefault();
      navigate(-1);
    }
  }

  return (
    <div className="route-page catalog-page product-page">
      <title>{product ? `${product.name} | Siesta` : "Product | Siesta"}</title>
      <main id="main-content">
        <p className="back-link"><Link to={backPath} onClick={goBack}>
          <span className="back-link-icon" aria-hidden="true">←</span><span>Back</span>
        </Link></p>
        <div aria-busy={status === "loading"}>
          {status === "loading" && !product && <LoadingState label="Loading product…" />}
          {status === "error" && <ErrorState error={error} onRetry={load} />}
          {notFound && <p role="status">This product could not be found.</p>}
          {product && !notFound && (
            <ProductDetail key={product.id} product={product} initialImage={handoff?.shownImage ?? 0} />
          )}
        </div>
      </main>
    </div>
  );
}
