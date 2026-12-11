import { useState } from "react";
import { safeImageUrl } from "../lib/product-display.js";

// Decorative category-level photography. Broken product images fall back to the existing category artwork.
export default function HomeCategoryVisual({ card }) {
  const [failed, setFailed] = useState([]);
  const pictures = (card.pictures ?? []).map(url => safeImageUrl(url)).filter(url => url && !failed.includes(url));
  return <span className="home-category-visual" data-count={pictures.length} aria-hidden="true">
    {pictures.length ? pictures.map((url, index) => <img key={url}
      className={`home-category-shot home-category-shot--${index + 1}`} src={url} alt="" loading="lazy" decoding="async"
      onError={() => setFailed(previous => [...previous, url])} />)
      : card.picture ? <img className="home-category-fallback" src={card.picture} alt="" loading="lazy" />
        : <span className="home-category-letter">{card.name.slice(0, 1)}</span>}
  </span>;
}
