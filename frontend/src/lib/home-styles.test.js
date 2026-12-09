import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// SCRUM-143: the home page is a hero, category cards, deals and popular products, not one coverflow per category.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = read("pages/HomePage.jsx");
const css = read("styles/home.css").replace(/\/\*[\s\S]*?\*\//g, "");

test("the home page has a hero with a Start shopping link to the product list", () => {
  assert.match(page, /<h1 id="home-hero-title">/);
  assert.match(page, /<Link className="ui-button home-hero-start" to="\/products">Start shopping<\/Link>/);
  assert.doesNotMatch(page, /CategoryCoverflow/);
});

test("the deals use the product card with its discount badge", () => {
  assert.match(page, /<section id="deals"/);
  assert.match(page, /<ProductCard key=\{product\.id\} product=\{product\} showDiscount \/>/);
});

test("the home grids get fewer columns at 1024px and 480px", () => {
  assert.match(css, /\.home-category-grid \{[^}]*repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 1024px\) \{[^@]*\.home-category-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  assert.match(css, /@media \(max-width: 480px\) \{[^@]*\.home-category-grid \{ grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(css, /@media \(max-width: 480px\) \{[^@]*\.catalog-page \.product-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test("the category cards stop moving with reduced motion", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.home-category-card:hover \{ transform: none; \}/);
});
