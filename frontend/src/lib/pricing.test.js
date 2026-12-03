import test from "node:test";
import assert from "node:assert/strict";
import { hasDiscount } from "./pricing.js";

test("a lower paid price shows both list and sale prices", () => assert.equal(hasDiscount(90, 100), true));
test("a free discounted item still shows the original price", () => assert.equal(hasDiscount(0, 100), true));
test("unchanged and old responses show a single price", () => {
  for (const value of [100, null, undefined]) assert.equal(hasDiscount(100, value), false);
});
test("invalid metadata never becomes a sale label", () => {
  for (const [price, original] of [[-1, 100], [90, "100"], [90, Infinity], [NaN, 100], [100, 90]])
    assert.equal(hasDiscount(price, original), false);
});

test("the discount badge shows a whole percent, or nothing without a discount (SCRUM-181)", async () => {
  const { discountPercent } = await import("./pricing.js");
  assert.equal(discountPercent(12750, 15900), 20);
  assert.equal(discountPercent(2700, 3000), 10);
  assert.equal(discountPercent(0, 100), 100);
  assert.equal(discountPercent(2100, 2100), null);
  assert.equal(discountPercent(2200, 2100), null);
  assert.equal(discountPercent(9999, 10000), null);
  assert.equal(discountPercent(Number.NaN, 100), null);
  assert.equal(discountPercent(100, undefined), null);
});
