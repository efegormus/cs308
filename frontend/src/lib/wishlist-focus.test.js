import test from "node:test";
import assert from "node:assert/strict";
import { focusIndexAfterRemoval } from "./wishlist-focus.js";

// SCRUM-220: after a removal the focus goes to the card that took its place, not back to the top of the page.
test("the focus goes to the card that took the removed card's place", () => {
  assert.equal(focusIndexAfterRemoval(3, 0), 0);
  assert.equal(focusIndexAfterRemoval(3, 1), 1);
});

test("when the last card was removed the focus goes to the new last card", () => {
  assert.equal(focusIndexAfterRemoval(2, 2), 1);
  assert.equal(focusIndexAfterRemoval(1, 5), 0);
});

test("when nothing is left the focus goes to the heading", () => {
  assert.equal(focusIndexAfterRemoval(0, 0), -1);
  assert.equal(focusIndexAfterRemoval(-1, 0), -1);
  assert.equal(focusIndexAfterRemoval(undefined, 0), -1);
});

test("an unknown removed position falls back to the first card", () => {
  assert.equal(focusIndexAfterRemoval(4, -1), 0);
  assert.equal(focusIndexAfterRemoval(4, undefined), 0);
});
