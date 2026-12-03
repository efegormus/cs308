import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// SCRUM-180: the order card has a bar with the total on the left and every action on the right.
const css = readFileSync(new URL("../styles/orders.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../pages/OrdersPage.jsx", import.meta.url), "utf8");

test("the action bar wraps and keeps every action a 44px target", () => {
  assert.match(css, /\.order-card-bar \{[^}]*flex-wrap: wrap[^}]*justify-content: space-between/);
  assert.match(css, /\.order-card-actions > a, \.orders-page \.order-card-pending \{[^}]*min-height: var\(--touch-target\)/);
});

test("orders.css uses theme tokens only, with no colors written out", () => {
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  assert.doesNotMatch(css, /var\(--[\w-]+,/);
});

test("the page puts details, invoice and cancel in the bar and keeps the review links under it", () => {
  const bar = page.slice(page.indexOf('className="order-card-bar"'), page.indexOf("order-review-links"));
  assert.match(bar, /order-card-total/);
  assert.match(bar, /View details/);
  assert.match(bar, /Download invoice \(PDF\)/);
  assert.match(bar, /<CancelOrder/);
  assert.doesNotMatch(page, /order-card-links/);
});
