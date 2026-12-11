// What the home page shows (SCRUM-143): the category cards, the deals and the popular products. Pure helpers, so Node
// can test them. The page loads the products once, in popularity order, and every section is cut from that list.
import { discountPercent } from "./pricing.js";
import { safeImageUrl } from "./product-display.js";

// The category pictures in public/assets/catalog, by file name.
const CATEGORY_PICTURES = new Set([
  "accessories", "audio", "cameras", "gaming", "laptops", "monitors", "phones", "tablets", "tv-video", "wearables"
]);

// The picture of a top-level category ("TV & Video" -> /assets/catalog/tv-video.svg), or null when there is none, as
// for a category a product manager added later.
export function categoryPicture(name) {
  if (typeof name !== "string") return null;
  const slug = name.trim().toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return CATEGORY_PICTURES.has(slug) ? `/assets/catalog/${slug}.svg` : null;
}

// The top-level category of every category id, following parentId (a broken or looping tree stops at the last known).
function rootsById(categories) {
  const byId = new Map(categories.map(category => [category.id, category]));
  const roots = new Map();
  for (const category of categories) {
    let current = category;
    const seen = new Set();
    while (current.parentId != null && byId.has(current.parentId) && !seen.has(current.id)) {
      seen.add(current.id);
      current = byId.get(current.parentId);
    }
    roots.set(category.id, current.id);
  }
  return roots;
}

// Prefer different brands/models to three colour variants of the same device.
// Validate URLs here with a fixed parsing base; the component resolves relative paths on this origin.
function categoryPictures(products) {
  const candidates = products.filter(product => safeImageUrl(product.imageUrl, "https://onlinestore.invalid/"));
  const chosen = [], models = new Set(), brands = new Set(), urls = new Set();
  for (const distinctBrands of [true, false]) {
    for (const product of candidates) {
      const model = (product.model || product.name).trim().toLowerCase();
      const brand = (product.brandName || "").trim().toLowerCase();
      if (models.has(model) || urls.has(product.imageUrl) || (distinctBrands && brands.has(brand))) continue;
      chosen.push(product.imageUrl); models.add(model); brands.add(brand); urls.add(product.imageUrl);
      if (chosen.length === 3) return chosen;
    }
  }
  return chosen;
}

// One card per top-level category that has products, with the products of its subcategories counted too. Most
// products first, then by name.
export function categoryCards(categories, products) {
  const roots = rootsById(categories);
  const counts = new Map();
  const grouped = new Map();
  for (const product of products) {
    const root = roots.get(product.categoryId);
    if (root !== undefined) {
      counts.set(root, (counts.get(root) ?? 0) + 1);
      if (!grouped.has(root)) grouped.set(root, []);
      grouped.get(root).push(product);
    }
  }
  return categories
    .filter(category => category.parentId == null && counts.has(category.id))
    .map(category => ({
      id: category.id, name: category.name, count: counts.get(category.id),
      pictures: categoryPictures(grouped.get(category.id)), picture: categoryPicture(category.name), href: `/products?categoryId=${category.id}`
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// The discounted products that are in stock, biggest discount first, then by name.
export function dealProducts(products, limit = 4) {
  return products
    .filter(product => product.stockQuantity > 0 && discountPercent(product.price, product.listPrice) !== null)
    .sort((a, b) => discountPercent(b.price, b.listPrice) - discountPercent(a.price, a.listPrice)
      || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// The first in-stock products of a list that is already in popularity order, leaving out the ones in skip (the
// deals), so no product shows twice.
export function popularProducts(products, skip = [], limit = 4) {
  const skipped = new Set(skip.map(product => product.id));
  return products.filter(product => product.stockQuantity > 0 && !skipped.has(product.id)).slice(0, limit);
}

// Use recognizable device families in the hero; product popularity can otherwise put a cable in front.
// Without category data, keep the existing first-pictured-products fallback.
export function heroProducts(products, limit = 3, categories = []) {
  const pictured = products.filter(product => typeof product.imageUrl === "string" && product.imageUrl !== "");
  const chosen = [];
  if (categories.length) {
    const roots = rootsById(categories);
    for (const name of ["phones", "laptops", "audio"]) {
      const category = categories.find(item => item.parentId == null && item.name.toLowerCase() === name);
      const family = category ? pictured.filter(product => roots.get(product.categoryId) === category.id) : [];
      const photo = family.find(product => product.stockQuantity > 0) ?? family[0];
      if (photo) chosen.push(photo);
    }
  }
  return [...chosen, ...pictured.filter(product => !chosen.some(item => item.id === product.id))].slice(0, limit);
}
