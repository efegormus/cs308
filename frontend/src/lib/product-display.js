// How a product is shown in the lists. Pure helpers, so Node can test them. Ported from wwwroot/js/products.js.
import { LOW_STOCK_THRESHOLD } from "./stock-management.js";

const priceFormat = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });

export function formatPrice(amount) {
  return priceFormat.format(amount);
}

// Only http and https image URLs are used. Anything else (javascript:, data:, a value that is not a URL) returns null,
// and the card shows its placeholder. A relative URL is resolved against base, which is the current page by default.
export function safeImageUrl(imageUrl, base = globalThis.location?.href) {
  if (typeof imageUrl !== "string" || imageUrl === "") return null;
  let url;
  try {
    url = new URL(imageUrl, base);
  } catch {
    return null;
  }
  return ["http:", "https:"].includes(url.protocol) ? url.href : null;
}

// The product's pictures for a gallery or the card thumbnails: the cover first, then the others in order, each made safe
// with safeImageUrl, without repeats, at most `limit`. Unsafe or missing URLs are left out.
export function productImageUrls(cover, urls, limit = Infinity, base = globalThis.location?.href) {
  const list = [];
  for (const url of [cover, ...(Array.isArray(urls) ? urls : [])]) {
    const safe = safeImageUrl(url, base);
    if (safe && !list.includes(safe)) list.push(safe);
    if (list.length >= limit) break;
  }
  return list;
}

export function stockLabel(stockQuantity) {
  const status = stockPill(stockQuantity);
  return { inStock: status.inStock, text: status.inStock ? `${status.text} · ${stockQuantity} available` : status.text };
}

// The stock line of a product card: the status only. The product page still shows the count (stockLabel).
export function stockStatus(stockQuantity) {
  const inStock = stockQuantity > 0;
  return { inStock, text: inStock ? "In stock" : "Out of stock" };
}

// SCRUM-176: the tone of the stock pill, "out", "low" (1 to the dashboard's low-stock threshold) or "in". Anything that is
// not a count above 0 is "out", the same as stockStatus. The card shows the tone, never the count.
export function stockTone(stockQuantity) {
  if (!Number.isFinite(stockQuantity) || stockQuantity <= 0) return "out";
  return stockQuantity <= LOW_STOCK_THRESHOLD ? "low" : "in";
}

// The pill on a product card: the tone and its text. "Low stock" still means the product can be added to the cart.
export function stockPill(stockQuantity) {
  const tone = stockTone(stockQuantity);
  return { tone, inStock: tone !== "out", text: tone === "out" ? "Out of stock" : tone === "low" ? "Low stock" : "In stock" };
}

// The spec row of a product card: the brand, or else the first line of the description (CSS cuts it with "…").
// null when the product has neither.
export function specRow(product) {
  if (product.brandName) return { kind: "brand", text: product.brandName };
  const firstLine = typeof product.description === "string" ? product.description.trim().split(/\r?\n/)[0].trim() : "";
  return firstLine ? { kind: "description", text: firstLine } : null;
}

// SCRUM-126: the rating line of a product card. The API sends averageRating (null when nobody rated) and ratingCount.
// Returns null for data that is not a sane rating, so the card shows "No ratings yet" instead of a wrong number.
export function ratingSummary(product) {
  const average = product?.averageRating;
  const count = product?.ratingCount;
  if (!Number.isSafeInteger(count) || count < 0) return null;
  if (count === 0) return { rated: false, count: 0, average: null, text: "No ratings yet", label: "No ratings yet" };
  if (!Number.isFinite(average) || average < 1 || average > 5) return null;
  const noun = count === 1 ? "rating" : "ratings";
  return { rated: true, count, average, text: `${average.toFixed(1)} (${count})`,
    label: `Rated ${average.toFixed(1)} out of 5 from ${count} ${noun}` };
}
