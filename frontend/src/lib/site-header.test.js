import test from "node:test";
import assert from "node:assert/strict";
import { COMPACT_AFTER, countBadgeBumps, countBadgeText, countLinkLabel, headerScroll, initials, listIndexAfterKey } from "./site-header.js";

test("the header shrinks when scrolling down past 72px and grows again when scrolling up", () => {
  let state = { compact: false, y: 0 };
  state = headerScroll(state, 40);
  assert.equal(state.compact, false);
  state = headerScroll(state, 300);
  assert.equal(state.compact, true);
  state = headerScroll(state, 303); // Jitter under 6px changes nothing.
  assert.deepEqual(state, { compact: true, y: 300 });
  state = headerScroll(state, 250);
  assert.equal(state.compact, false);
  state = headerScroll(state, 400);
  assert.equal(state.compact, true);
  assert.deepEqual(headerScroll(state, COMPACT_AFTER), { compact: false, y: COMPACT_AFTER });
});

test("a missing or odd scroll value counts as the top of the page", () => {
  assert.deepEqual(headerScroll(undefined, Number.NaN), { compact: false, y: 0 });
  assert.deepEqual(headerScroll({ compact: true, y: 500 }, -20), { compact: false, y: 0 });
});

test("initials take the first and last word, in Turkish upper case, and never come back empty", () => {
  assert.equal(initials("Ada Lovelace"), "AL");
  assert.equal(initials("  ilker  can  yılmaz "), "İY");
  assert.equal(initials("Cher"), "C");
  assert.equal(initials(""), "?");
  assert.equal(initials(null), "?");
  assert.equal(initials("😀 Smile"), "😀S");
});

test("arrow keys move through the list and wrap; Home and End jump; other keys are ignored", () => {
  assert.equal(listIndexAfterKey(0, "ArrowDown", 3), 1);
  assert.equal(listIndexAfterKey(2, "ArrowDown", 3), 0);
  assert.equal(listIndexAfterKey(0, "ArrowUp", 3), 2);
  assert.equal(listIndexAfterKey(1, "Home", 3), 0);
  assert.equal(listIndexAfterKey(1, "End", 3), 2);
  assert.equal(listIndexAfterKey(1, "Enter", 3), null);
  assert.equal(listIndexAfterKey(7, "ArrowDown", 3), 1);
  assert.equal(listIndexAfterKey(0, "ArrowDown", 0), null);
});

test("a count bubble is hidden at 0 or when unknown and stops at 99+", () => {
  assert.equal(countBadgeText(null), "");
  assert.equal(countBadgeText(0), "");
  assert.equal(countBadgeText(-2), "");
  assert.equal(countBadgeText(1.5), "");
  assert.equal(countBadgeText(1), "1");
  assert.equal(countBadgeText(99), "99");
  assert.equal(countBadgeText(100), "99+");
});

test("a counted link names the count, with item or items, and only the name while it is unknown", () => {
  assert.equal(countLinkLabel("Wishlist", null), "Wishlist");
  assert.equal(countLinkLabel("Wishlist", Number.NaN), "Wishlist");
  assert.equal(countLinkLabel("Wishlist", 0), "Wishlist, 0 items");
  assert.equal(countLinkLabel("Wishlist", 1), "Wishlist, 1 item");
  assert.equal(countLinkLabel("Wishlist", 150), "Wishlist, 150 items");
  assert.equal(countLinkLabel("Cart", 2), "Cart, 2 items");
});

test("a count bubble bumps only when a known count changes what it shows", () => {
  assert.equal(countBadgeBumps(null, 3), false); // The first load.
  assert.equal(countBadgeBumps(3, 3), false);
  assert.equal(countBadgeBumps(3, 4), true);
  assert.equal(countBadgeBumps(4, 3), true);
  assert.equal(countBadgeBumps(0, 1), true); // The bubble appears.
  assert.equal(countBadgeBumps(1, 0), false); // The bubble goes away.
  assert.equal(countBadgeBumps(3, null), false); // Signed out or failed.
  assert.equal(countBadgeBumps(120, 121), false); // "99+" both times.
  assert.equal(countBadgeBumps(99, 100), true);
});
