import test from "node:test";
import assert from "node:assert/strict";
import { JUST_PLACED, isJustPlaced } from "./order-placed.js";

// SCRUM-219: "Thank you, your order is placed." only right after the checkout.
test("the checkout's state says the order was just placed", () => {
  assert.equal(isJustPlaced(JUST_PLACED), true);
  assert.equal(isJustPlaced({ justPlaced: true }), true);
});

test("an order opened from a link, a reload without state or a bad state is not just placed", () => {
  for (const state of [null, undefined, {}, { justPlaced: false }, { justPlaced: "true" }, { justPlaced: 1 }, "justPlaced", 7])
    assert.equal(isJustPlaced(state), false, String(JSON.stringify(state)));
});

test("the shared state cannot be changed by a page", () => {
  assert.throws(() => { "use strict"; JUST_PLACED.justPlaced = false; }, TypeError);
  assert.equal(isJustPlaced(JUST_PLACED), true);
});
