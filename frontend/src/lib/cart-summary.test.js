import test from "node:test";
import assert from "node:assert/strict";
import { cartListTotal, cartSavings } from "./cart-summary.js";

const items = [
  { unitPrice: 12750, listUnitPrice: 15900, quantity: 1 },
  { unitPrice: 2550, listUnitPrice: 2550, quantity: 2 },
  { unitPrice: 100, quantity: 1 },
];

test("savings add up the discount of every discounted line times its quantity", () => {
  assert.equal(cartSavings(items), 3150);
  assert.equal(cartSavings([{ unitPrice: 9.9, listUnitPrice: 10, quantity: 3 }]), 0.3);
});
test("the list total is what the cart would cost without discounts", () => {
  assert.equal(cartListTotal(items), 21100);
});
test("a cart without discounts or items saves nothing", () => {
  assert.equal(cartSavings([{ unitPrice: 5, quantity: 2 }]), 0);
  assert.equal(cartSavings([]), 0);
  assert.equal(cartListTotal(), 0);
});
