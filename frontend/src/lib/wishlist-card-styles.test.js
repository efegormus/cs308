import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// SCRUM-181: Remove is a 44px round icon button with a text label for screen readers; the badge shows the discount.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("styles/wishlist.css");
const page = read("pages/WishlistPage.jsx");

test("the Remove icon button is a 44px target with a visible focus ring", () => {
  assert.match(css, /\.wishlist-remove \{[^}]*width: var\(--touch-target\); height: var\(--touch-target\)/);
  assert.match(css, /\.wishlist-remove:focus-visible \{ outline: 3px solid var\(--focus\)/);
});

test("the icon is decoration and the button is named by the product", () => {
  assert.match(page, /aria-label=\{removing \? `Removing \$\{product\.name\}…` : `Remove \$\{product\.name\} from wishlist`\}/);
  assert.match(page, /<span aria-hidden="true">\{removing \? "…" : "✕"\}<\/span>/);
});

test("the discount badge is read as a percent and the empty state offers the catalog", () => {
  assert.match(page, /aria-label=\{`\$\{percent\} percent off`\}/);
  assert.match(page, /<EmptyState icon="♡" title="Your wishlist is empty"/);
  assert.match(page, /className="ui-button" to="\/products">Browse products/);
});

test("the X shows on hover and focus with a mouse and is always shown on a touch screen", () => {
  assert.match(css, /@media \(hover: hover\) \{[^}]*\.wishlist-remove \{ opacity: 0;/);
  assert.match(css, /\.wishlist-card:hover \.wishlist-remove, \.wishlist-page \.wishlist-card:focus-within \.wishlist-remove/);
  assert.doesNotMatch(css.replace(/@media \(hover: hover\)[\s\S]*$/, ""), /\.wishlist-remove \{[^}]*opacity: 0;/);
  assert.match(page, /removing \? "wishlist-remove is-removing" : "wishlist-remove"/);
});
