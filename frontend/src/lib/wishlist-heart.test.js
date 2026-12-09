import assert from "node:assert/strict";
import test from "node:test";
import { heartDisabled, heartLabel, heartRole, wishlistErrorText } from "./wishlist-heart.js";

// SCRUM-184: the states of the card's heart (and the product page's, which shares them).
test("the heart knows guests, customers and staff once the account is known", () => {
  assert.equal(heartRole(null, false), "pending");
  assert.equal(heartRole({ role: "Customer" }, false), "pending");
  assert.equal(heartRole(null, true), "guest");
  assert.equal(heartRole({ role: "Customer" }, true), "customer");
  for (const role of ["ProductManager", "SalesManager", "SupportAgent"]) assert.equal(heartRole({ role }, true), "staff");
});

test("a guest can always press the heart; a customer once the saved state is known and nothing is pending", () => {
  assert.equal(heartDisabled({ role: "pending", saved: null, busy: false }), true);
  assert.equal(heartDisabled({ role: "guest", saved: null, busy: false }), false);
  assert.equal(heartDisabled({ role: "customer", saved: null, busy: false }), true);
  assert.equal(heartDisabled({ role: "customer", saved: false, busy: false }), false);
  assert.equal(heartDisabled({ role: "customer", saved: true, busy: false }), false);
  assert.equal(heartDisabled({ role: "customer", saved: true, busy: true }), true);
});

test("the card heart's name says the product and what a press does", () => {
  assert.equal(heartLabel("Atlas Desk Lamp", false), "Save Atlas Desk Lamp to wishlist");
  assert.equal(heartLabel("Atlas Desk Lamp", true), "Remove Atlas Desk Lamp from wishlist");
});

test("a failed save explains an expired session, a non-customer account and anything else", () => {
  assert.match(wishlistErrorText(401), /session expired/);
  assert.equal(wishlistErrorText(403), "A customer account is required to use a wishlist.");
  assert.equal(wishlistErrorText(500), "We couldn't update your wishlist. Please try again.");
  assert.equal(wishlistErrorText(undefined), "We couldn't update your wishlist. Please try again.");
});
