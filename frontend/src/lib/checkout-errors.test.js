import test from "node:test";
import assert from "node:assert/strict";
import { checkoutMessage, checkoutNextStep, checkoutReason } from "./checkout-errors.js";

test("each known title maps to one reason, only on the status the API uses it for", () => {
  assert.equal(checkoutReason(409, "Your cart is empty. Add products before checkout."), "cart-empty");
  assert.equal(checkoutReason(409, "Some products are unavailable or exceed stock. Update your cart before checkout."), "stock-changed");
  assert.equal(checkoutReason(400, "Enter valid mock payment details."), "card-invalid");
  assert.equal(checkoutReason(400, "Your cart is empty. Add products before checkout."), null);
  assert.equal(checkoutReason(409, "Enter valid mock payment details."), null);
  assert.equal(checkoutReason(409, null), null);
  assert.equal(checkoutReason(500, "Your cart is empty. Add products before checkout."), null);
});

test("messages are plain English sentences owned by the frontend; unknown reasons have none", () => {
  for (const reason of ["cart-empty", "already-placed", "prices-changed", "stock-changed", "cart-review", "checkout-changed", "card-invalid"]) {
    assert.match(checkoutMessage({ reason }), /^[A-Z][^_]*[.]$/, reason);
  }
  assert.equal(checkoutMessage({ reason: "profile-incomplete" }), null);
  assert.equal(checkoutMessage({ reason: "constructor" }), null);
  assert.equal(checkoutMessage(null), null);
});

test("a 409 points to the orders list when the order exists, otherwise to the cart", () => {
  assert.deepEqual(checkoutNextStep({ status: 409, reason: "already-placed" }), { to: "/orders", label: "View your orders" });
  assert.deepEqual(checkoutNextStep({ status: 409, reason: "prices-changed" }), { to: "/cart", label: "Review your cart" });
  assert.deepEqual(checkoutNextStep({ status: 409 }), { to: "/cart", label: "Review your cart" });
  assert.equal(checkoutNextStep({ status: 402 }), null);
  assert.equal(checkoutNextStep(null), null);
});
