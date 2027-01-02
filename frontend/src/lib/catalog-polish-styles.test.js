import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The catalog and card polish keeps to tokens, keeps the 44px targets and stops its motion when the
// person asks for less. These are style checks, like the other *-styles tests, because the components are JSX.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const block = (file, marker) => {
  const text = read(file);
  const start = text.indexOf(marker);
  assert.notEqual(start, -1, marker);
  return text.slice(start);
};
const products = block("styles/products.css", ".catalog-page .category-section-header {").replace(/\/\*[\s\S]*?\*\//g, "");
const noFixedColors = css => css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:white|black)\b(?!-)|rgba?\(/g) ?? [];

test("the category section and card rules use tokens only", () => {
  assert.deepEqual(noFixedColors(products), []);
});

test("the card lift happens only where hover exists, and reduced motion removes the transition and the lift", () => {
  assert.match(products, /@media \(hover: hover\) \{\s*\.catalog-page \.product-card:hover \{ transform: translateY\(-3px\)/);
  const reduced = products.slice(products.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reduced, /\.product-card \{ transition: none; \}/);
  assert.match(reduced, /\.product-card:hover \{ transform: none; \}/);
});

test("a control inside a card shows a focus ring on the card", () => {
  assert.match(products, /\.product-card:focus-within \{ box-shadow: 0 0 0 3px var\(--focus\)/);
});

test("the stock pill has a tone for low stock and the skeleton card keeps the 1:1 image ratio", () => {
  assert.match(products, /\.stock--low::before \{ background: var\(--focus\); \}/);
  assert.match(products, /\.skeleton-bar--media \{[^}]*aspect-ratio: 1 \/ 1/);
});

test("the product card shows the sale badge with a text for screen readers", () => {
  const source = read("components/ProductCard.jsx");
  assert.match(source, /discountPercent\(product\.price, product\.listPrice\)/);
  assert.match(source, /ui-visually-hidden">\{percent\} percent off/);
});

test("the products page shows the skeleton only while loading with nothing to show, and the skeleton is hidden from screen readers", () => {
  assert.match(read("pages/ProductsPage.jsx"), /status === "loading" && sections\.length === 0 && <ProductGridSkeleton \/>/);
  assert.match(read("components/ProductGridSkeleton.jsx"), /aria-hidden="true"/);
});
