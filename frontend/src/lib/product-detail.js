// Pure helpers for the product detail page (SCRUM-110), so Node can test them. Ported from wwwroot/js/product.js.

// The id comes from the address bar (/product?id=3), so it is validated before it is used.
// Only plain decimal digits are accepted: no sign, no decimals, no spaces, within JavaScript’s safe integer range.
export function parseProductId(raw) {
  if (typeof raw !== "string" || !/^\d{1,16}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const warrantyLabel = value => typeof value === "string"
  ? value.replace(/\s*\(demo\)/gi, "").replace(/^\s*Active\s*[—–:-]\s*/i, "").trim()
  : value;

// The rows of the specification list. A row without a value is left out.
export function specRows(product) {
  return [
    ["Product ID", Number.isSafeInteger(product.id) && product.id > 0 ? String(product.id) : null],
    ["Model", product.model],
    ["Serial number", product.serialNumber],
    ["Warranty", warrantyLabel(product.warrantyStatus)],
    ["Distributor", product.distributorInformation]
  ].filter(([, value]) => typeof value === "string" && value.trim() !== "")
    .map(([label, value]) => ({ label, value }));
}

// The loaded value of a detail request. fetchProduct returns null for an unknown product, and the request
// hook only accepts a non-null value, so the product is wrapped.
export function isLoadedProduct(data) {
  return data !== null && typeof data === "object" && "product" in data;
}

// The nine required public fields must be present on a real product-detail response.
export function isCompleteProduct(product) {
  return Number.isSafeInteger(product?.id) && product.id > 0
    && [product.name, product.model, product.serialNumber, product.description, product.warrantyStatus, product.distributorInformation]
      .every(value => typeof value === "string" && value.trim().length > 0)
    && Number.isFinite(product.price) && product.price >= 0
    && Number.isSafeInteger(product.stockQuantity) && product.stockQuantity >= 0;
}

// SCRUM-185: which picture the gallery shows first. The product card passes the picture it showed (SCRUM-184), so the
// page opens on the same one; anything that is not an index of the gallery falls back to the cover (0).
export function initialImageIndex(value, count) {
  return Number.isSafeInteger(value) && value >= 0 && value < count ? value : 0;
}

// SCRUM-185: the four "At a glance" cards, always in this order. A missing value reads "Not specified".
export function glanceItems(product) {
  const text = value => (typeof value === "string" && value.trim() !== "" ? value.trim() : "Not specified");
  const stock = product?.stockQuantity;
  return [
    { label: "Model", value: text(product?.model) },
    { label: "Warranty", value: text(warrantyLabel(product?.warrantyStatus)) },
    { label: "Availability", value: Number.isSafeInteger(stock) && stock > 0 ? `${stock} in stock` : "Out of stock" },
    { label: "Brand", value: text(product?.brandName) }
  ];
}

/**
 * What a product card hands the product page in its link's state (SCRUM-184): { product, shownImage }. Used only when
 * it is a usable product with the id the address asks for (an old state or a mistyped address never shows another
 * product); shownImage falls back to 0. Returns null otherwise.
 */
export function cardHandoff(state, id) {
  const product = state?.product;
  // The checks of catalog-api.js isValidProduct (that module imports this one, so they are not imported back).
  const usable = Number.isInteger(product?.id) && typeof product.name === "string"
    && Number.isFinite(product.price) && product.price >= 0
    && Number.isInteger(product.stockQuantity) && product.stockQuantity >= 0;
  if (id === null || !usable || product.id !== id) return null;
  const shownImage = Number.isSafeInteger(state.shownImage) && state.shownImage >= 0 ? state.shownImage : 0;
  return { product, shownImage };
}
