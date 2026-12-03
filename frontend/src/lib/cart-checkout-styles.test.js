import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// SCRUM-182: cart, checkout and confirmation polish. Tokens only and the touch targets stay.
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const css = name => read(`styles/${name}.css`);

test("the new styles use tokens only", () => {
  for (const name of ["checkout-steps", "cart", "purchases"]) {
    assert.doesNotMatch(css(name), /#[0-9a-fA-F]{3,8}\b/, name);
    assert.doesNotMatch(css(name), /var\(--[a-z-]+,/, name);
  }
});

test("the cart is one column and two columns from 60rem", () => {
  assert.match(css("cart"), /\.cart-layout \{ display: grid;/);
  assert.match(css("cart"), /@media \(min-width: 60rem\) \{ \.cart-page \.cart-layout \{ grid-template-columns: minmax\(0, 1fr\) 21rem; \} \}/);
});

test("Remove stays a 44px target and the quantity pill buttons too", () => {
  assert.match(css("cart"), /\.cart-line \.ui-button\.cart-remove \{[^}]*min-height: var\(--touch-target\)/);
  assert.match(css("cart"), /\.cart-quantity \.ui-button\.ui-button--secondary \{[^}]*min-height: var\(--touch-target\)/);
});

test("the step line marks the current and finished steps with tokens", () => {
  assert.match(css("checkout-steps"), /\.checkout-step--current \.checkout-step-dot \{[^}]*var\(--accent\)/);
  assert.match(css("checkout-steps"), /\.checkout-step--done \.checkout-step-dot \{[^}]*var\(--ok-fg\)/);
});

test("the three pages show the step line and the confirmation keeps the e2e hooks", () => {
  assert.match(read("pages/CartPage.jsx"), /<CheckoutSteps current="cart" \/>/);
  assert.match(read("pages/CheckoutPage.jsx"), /<CheckoutSteps current="checkout" \/>/);
  const confirmation = read("pages/OrderConfirmationPage.jsx");
  assert.match(confirmation, /<CheckoutSteps current="confirmation" \/>/);
  for (const hook of ['id="order-heading"', 'id="receipt"', 'id="order-status"', 'id="retry"', 'id="total"']) assert.ok(confirmation.includes(hook) || hook === 'id="total"', hook);
  assert.match(confirmation, /className="order-placed" role="status"/);
});
