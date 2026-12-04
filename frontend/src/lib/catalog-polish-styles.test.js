import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// SCRUM-176: the catalog and product page polish keeps to tokens, keeps the 44px targets and stops its motion when the
// person asks for less. These are style checks, like the other *-styles tests, because the components are JSX.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const block = (file, marker) => {
  const text = read(file);
  return text.slice(text.indexOf(marker));
};
const products = block("styles/products.css", "SCRUM-176").replace(/\/\*[\s\S]*?\*\//g, "");
const detail = block("styles/product-detail.css", "SCRUM-176").replace(/\/\*[\s\S]*?\*\//g, "");
const noFixedColors = css => css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:white|black)\b(?!-)|rgba?\(/g) ?? [];

test("the SCRUM-176 rules use tokens only", () => {
  assert.deepEqual(noFixedColors(products), []);
  assert.deepEqual(noFixedColors(detail), []);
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

test("the product gallery spans its first image, shrinks the others and the details stay a framed block", () => {
  assert.match(detail, /\.product-gallery > :first-child \{ grid-column: 1 \/ -1; \}/);
  assert.match(detail, /\.product-gallery > :not\(:first-child\) \{\s*height: 84px/);
  assert.match(detail, /\.product-buy \{[^}]*border: 1px solid var\(--line\)/);
});

test("the gallery is sticky only from 769px, where it sits beside the details", () => {
  assert.match(detail, /@media \(min-width: 769px\) \{\s*\.product-page \.product-detail \.product-gallery \{ position: sticky;/);
});

test("the product card and the detail page show the sale badge with a text for screen readers", () => {
  for (const file of ["components/ProductCard.jsx", "components/ProductDetail.jsx"]) {
    const source = read(file);
    assert.match(source, /discountPercent\(product\.price, product\.listPrice\)/, file);
    assert.match(source, /ui-visually-hidden">\{percent\} percent off/, file);
  }
});

test("the products page shows the skeleton only while loading with nothing to show, and the skeleton is hidden from screen readers", () => {
  assert.match(read("pages/ProductsPage.jsx"), /status === "loading" && sections\.length === 0 && <ProductGridSkeleton \/>/);
  assert.match(read("components/ProductGridSkeleton.jsx"), /aria-hidden="true"/);
});
