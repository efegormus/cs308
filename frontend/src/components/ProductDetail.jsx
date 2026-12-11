import Price from "./Price.jsx";
import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { productImageUrls, stockLabel, stockPill } from "../lib/product-display.js";
import { glanceItems, initialImageIndex, specRows } from "../lib/product-detail.js";
import { productMotionVars } from "../lib/product-motion.js";
import AddToCart from "./AddToCart.jsx";
import WishlistButton from "./WishlistButton.jsx";
import ProductReviews from "./ProductReviews.jsx";

// One product with its stock count (SCRUM-45 / SCRUM-110). Give it key={product.id}, so a different product
// starts without the "image failed" state of the previous one. Everything is rendered as text, never as HTML.
// SCRUM-185 layout: a hero band with the gallery (large square picture, stock badge, a 4-column thumbnail strip) and
// the details (category and brand, title, description, price and stock, [quantity] [Add to cart] [heart]); then
// "At a glance", then "Technical details" next to the reviews. initialImage picks the first picture shown (the
// product card passes the one it showed, SCRUM-184); an index outside the gallery means the cover.
export default function ProductDetail({ product, initialImage = 0 }) {
  // The cover first, then the other pictures in order; choosing a thumbnail shows it as the large picture (SCRUM-197).
  const gallery = productImageUrls(product.imageUrl,
    Array.isArray(product.images) ? product.images.map(image => image?.url) : []);
  const [imageFailed, setImageFailed] = useState(false);
  const [shownImage, setShownImage] = useState(() => initialImageIndex(initialImage, gallery.length));
  const imageUrl = gallery[Math.min(shownImage, gallery.length - 1)] ?? null;
  const stock = stockLabel(product.stockQuantity);
  const status = stockPill(product.stockQuantity);
  const picture = useRef(null);
  const glanceId = useId();
  const specsId = useId();
  // The large picture carries the name the view transition from the product card uses (SCRUM-184); only it has it.
  const transitionName = { viewTransitionName: `product-image-${product.id}` };

  return (
    <article className="product-detail" style={productMotionVars()}>
      <div className="product-hero">
        <div className="product-gallery">
          <div className="product-image-frame">
            {imageUrl && !imageFailed ? (
              <img ref={picture} className="product-image" src={imageUrl} alt={product.name} style={transitionName}
                onError={() => setImageFailed(true)} />
            ) : <div ref={picture} className="image-placeholder" style={transitionName}>No image available</div>}
            <span className={`product-stock-badge is-${status.tone}`}>{status.text}</span>
          </div>
          {gallery.length > 1 && (
            <div className="product-thumbs">
              {gallery.map((url, index) => (
                <button key={url} type="button" className="product-thumb" aria-pressed={index === shownImage}
                  aria-label={`Show picture ${index + 1} of ${gallery.length}`}
                  onClick={() => { setShownImage(index); setImageFailed(false); }}>
                  <img src={url} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="product-info">
          <p className="product-category">
            <Link className="product-category-link" to={`/products?categoryId=${product.categoryId}`}>
              {product.categoryName}<span aria-hidden="true">›</span>
            </Link>
            {product.brandName && <span className="product-brand">
              <span className="product-brand-prefix">by</span> {product.brandName}
            </span>}
          </p>
          <h1>{product.name}</h1>
          {product.description && <p className="product-description">{product.description}</p>}
          <p className="price"><Price price={product.price} listPrice={product.listPrice} /></p>
          <p className={`stock${status.tone === "low" ? " low-stock" : !stock.inStock ? " out-of-stock" : ""}`}>{stock.text}</p>
          <div className="product-actions">
            <AddToCart product={product} flightSource={() => picture.current} />
            <WishlistButton productId={product.id} />
          </div>
        </div>
      </div>

      <section className="product-glance" aria-labelledby={glanceId}>
        <h2 id={glanceId}>At a glance</h2>
        <ul>
          {glanceItems(product).map(item => (
            <li key={item.label} className="product-glance-card">
              <span className="product-glance-label">{item.label}</span>
              <span className="product-glance-value">{item.value}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="product-more">
        <section className="product-tech" aria-labelledby={specsId}>
          <h2 id={specsId}>Technical details</h2>
          <dl className="product-specs">
            {specRows(product).map(row => (
              <div key={row.label} className="product-spec-row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <ProductReviews productId={product.id} />
      </div>
    </article>
  );
}
