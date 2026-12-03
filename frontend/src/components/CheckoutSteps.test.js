import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CartSummary } from "./CartSummary.js";
import { CheckoutSteps } from "./CheckoutSteps.js";

const render = (component, props) => renderToStaticMarkup(createElement(component, props));

test("the step line marks earlier steps done and announces the current one", () => {
  const html = render(CheckoutSteps, { current: "checkout" });
  assert.match(html, /aria-label="Checkout progress"/);
  assert.match(html, /checkout-step--done[^>]*><span class="checkout-step-dot" aria-hidden="true">✓<\/span>Cart/);
  assert.match(html, /checkout-step--current" aria-current="step"><span[^>]*>2<\/span>Checkout/);
  assert.match(html, /checkout-step--todo[^>]*><span[^>]*>3<\/span>Confirmation/);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
});

test("on the cart page no step is done", () => {
  assert.doesNotMatch(render(CheckoutSteps, { current: "cart" }), /checkout-step--done/);
});

const cart = {
  itemCount: 3, total: 17850,
  items: [{ unitPrice: 12750, listUnitPrice: 15900, quantity: 1 }, { unitPrice: 2550, listUnitPrice: 2550, quantity: 2 }],
};

test("the order summary shows items, savings, the total and the action", () => {
  const html = render(CartSummary, { cart, action: createElement("a", { href: "/checkout" }, "Proceed to checkout") });
  assert.match(html, /<h2 id="cart-summary-heading">Order summary<\/h2>/);
  assert.match(html, /You save<\/span><span>−/);
  assert.match(html, /Total \(3 items\)/);
  assert.match(html, /<a href="\/checkout">Proceed to checkout<\/a>/);
});

test("the order summary has no savings rows without a discount and shows a note when given", () => {
  const html = render(CartSummary, { cart: { itemCount: 1, total: 100, items: [{ unitPrice: 100, quantity: 1 }] }, note: "Remove the unavailable items." });
  assert.doesNotMatch(html, /You save/);
  assert.match(html, /Total \(1 item\)/);
  assert.match(html, /role="status">Remove the unavailable items\./);
});
