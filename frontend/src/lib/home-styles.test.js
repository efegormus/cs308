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
  assert.match(page, /<ProductCard key=\{product\.id\} product=\{product\} showThumbnails=\{false\} showDiscount \/>/);
});

test("the home grids get fewer columns at 1024px and 480px", () => {
  assert.match(css, /\.home-category-grid \{[^}]*repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 1024px\) \{[^@]*\.home-category-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  assert.match(css, /@media \(max-width: 480px\) \{[^@]*\.home-category-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /@media \(max-width: 480px\) \{[^@]*\.catalog-page \.product-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test("the category cards stop moving with reduced motion", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.home-category-card:hover \{ transform: none; \}/);
});

// SCRUM-220: white text on the Start shopping button must reach 4.5:1 (WCAG AA for normal text).
const luminance = ([red, green, blue]) => {
  const linear = value => { const channel = value / 255; return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
};
const contrast = (a, b) => { const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (light + 0.05) / (dark + 0.05); };
const hex = value => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16));

test("the Start shopping button's blue gives white text a contrast of at least 4.5:1", () => {
  const tokens = read("styles/design-system.css");
  const headerAccent = hex(tokens.match(/--header-accent:\s*(#[0-9a-fA-F]{6})/)[1]);
  const rule = css.match(/a\.home-hero-start \{([^}]*)\}/)[1];
  const mix = rule.match(/background:\s*color-mix\(in srgb, var\(--header-accent\) (\d+)%, black\)/);
  assert.ok(mix, "the button background is --header-accent mixed with black");
  const share = Number(mix[1]) / 100;
  const background = headerAccent.map(channel => channel * share);
  assert.ok(contrast(background, [255, 255, 255]) >= 4.5, String(contrast(background, [255, 255, 255])));
  // The plain accent was 4.05:1, which is the reason for the mix.
  assert.ok(contrast(headerAccent, [255, 255, 255]) < 4.5);
});
