import Price from "./Price.jsx";
import { useState } from "react";
import { Link } from "react-router";
import { safeImageUrl, stockLabel, stockTone } from "../lib/product-display.js";
import { discountPercent } from "../lib/pricing.js";
import { specRows } from "../lib/product-detail.js";
import Badge from "./ui/Badge.jsx";
import AddToCart from "./AddToCart.jsx";
import WishlistButton from "./WishlistButton.jsx";
import ProductReviews from "./ProductReviews.jsx";

// One product with its stock count (SCRUM-45 / SCRUM-110). Give it key={product.id}, so a different product
// starts without the "image failed" state of the previous one. Everything is rendered as text, never as HTML.
export default function ProductDetail({ product }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = safeImageUrl(product.imageUrl);
  const gallery = Array.isArray(product.images)
    ? product.images.map(image => ({ ...image, safeUrl: safeImageUrl(image.url) })).filter(image => image.safeUrl)
    : [];
  const stock = stockLabel(product.stockQuantity);
  const tone = stockTone(product.stockQuantity);
  const percent = discountPercent(product.price, product.listPrice);

  return (
    <article className="product-detail">
      <div className="product-gallery">
        {gallery.length > 0 ? gallery.map((image, index) => (
          <img key={`${image.url}-${index}`} className="product-image" src={image.safeUrl}
            alt={image.altText || product.name} loading={index === 0 ? "eager" : "lazy"} />
        )) : imageUrl && !imageFailed ? (
          <img className="product-image" src={imageUrl} alt={product.name} onError={() => setImageFailed(true)} />
        ) : <div className="image-placeholder">No image available</div>}
      </div>
      <div className="product-info">
        <p className="product-category">
          <Link to={`/products?categoryId=${product.categoryId}`}>{product.categoryName}</Link>
        </p>
        <h1>{product.name}</h1>
        {product.brandName && <p className="product-brand">{product.brandName}</p>}
        {product.description && <p className="product-description">{product.description}</p>}
        {/* SCRUM-176: price, stock and the buy actions sit together in one framed block. */}
        <div className="product-buy">
          <p className="price">
            <Price price={product.price} listPrice={product.listPrice} />
            {percent !== null && (
              <Badge className="product-badge-inline">
                <span aria-hidden="true">−{percent}%</span>
                <span className="ui-visually-hidden">{percent} percent off</span>
              </Badge>
            )}
          </p>
          <p className={`stock stock--${tone}${stock.inStock ? "" : " out-of-stock"}`}>{stock.text}</p>
          <AddToCart product={product} />
          <WishlistButton productId={product.id} />
        </div>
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
