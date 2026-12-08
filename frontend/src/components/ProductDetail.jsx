import Price from "./Price.jsx";
import { useState } from "react";
import { Link } from "react-router";
import { formatPrice, productImageUrls, stockLabel } from "../lib/product-display.js";
import { specRows } from "../lib/product-detail.js";
import AddToCart from "./AddToCart.jsx";
import WishlistButton from "./WishlistButton.jsx";
import ProductReviews from "./ProductReviews.jsx";

// One product with its stock count (SCRUM-45 / SCRUM-110). Give it key={product.id}, so a different product
// starts without the "image failed" state of the previous one. Everything is rendered as text, never as HTML.
export default function ProductDetail({ product }) {
  const [imageFailed, setImageFailed] = useState(false);
  const [shownImage, setShownImage] = useState(0);
  // The cover first, then the other pictures in order; choosing a thumbnail shows it as the large picture.
  const gallery = productImageUrls(product.imageUrl,
    Array.isArray(product.images) ? product.images.map(image => image?.url) : []);
  const imageUrl = gallery[Math.min(shownImage, gallery.length - 1)] ?? null;
  const stock = stockLabel(product.stockQuantity);

  return (
    <article className="product-detail">
      <div className="product-gallery">
        {imageUrl && !imageFailed ? (
          <img className="product-image" src={imageUrl} alt={product.name} onError={() => setImageFailed(true)} />
        ) : <div className="image-placeholder">No image available</div>}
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
          <Link to={`/products?categoryId=${product.categoryId}`}>{product.categoryName}</Link>
        </p>
        <h1>{product.name}</h1>
        {product.brandName && <p className="product-brand">{product.brandName}</p>}
        {product.description && <p className="product-description">{product.description}</p>}
        <p className="price"><Price price={product.price} listPrice={product.listPrice} /></p>
        <p className={stock.inStock ? "stock" : "stock out-of-stock"}>{stock.text}</p>
        <AddToCart product={product} />
        <WishlistButton productId={product.id} />
        <dl className="product-specs">
          {specRows(product).map(row => (
            <div key={row.label} style={{ display: "contents" }}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <ProductReviews productId={product.id} />
      </div>
    </article>
  );
}
