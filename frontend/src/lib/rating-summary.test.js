import test from "node:test";
import assert from "node:assert/strict";
import {
  basedOnText, characterCount, COMMENT_MAX, initials, ratingBars, ratingWord, reviewDate, starFillPercent
} from "./rating-summary.js";

// SCRUM-185: the reviews section of the product page.
test("ratingWord names 1 to 5 and nothing else", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(ratingWord), ["Poor", "Fair", "Good", "Very good", "Excellent"]);
  assert.equal(ratingWord(0), "");
  assert.equal(ratingWord(6), "");
  assert.equal(ratingWord(2.5), "");
  assert.equal(ratingWord("5"), "");
});

test("starFillPercent is the average out of 5, clamped", () => {
  assert.equal(starFillPercent(5), 100);
  assert.equal(starFillPercent(4.75), 95);
  assert.equal(starFillPercent(3.33), 66.6);
  assert.equal(starFillPercent(1), 20);
  assert.equal(starFillPercent(7), 100);
  assert.equal(starFillPercent(-1), 0);
  assert.equal(starFillPercent(null), 0);
  assert.equal(starFillPercent(NaN), 0);
});

test("ratingBars lists 5 to 1 stars with counts and whole percentages", () => {
  assert.deepEqual(ratingBars({ 1: 0, 2: 1, 3: 1, 4: 3, 5: 7 }, 12), [
    { star: 5, count: 7, percent: 58 },
    { star: 4, count: 3, percent: 25 },
    { star: 3, count: 1, percent: 8 },
    { star: 2, count: 1, percent: 8 },
    { star: 1, count: 0, percent: 0 }
  ]);
  assert.deepEqual(ratingBars({}, 0).map(bar => bar.percent), [0, 0, 0, 0, 0]);
  assert.deepEqual(ratingBars(undefined, 3).map(bar => bar.count), [0, 0, 0, 0, 0]);
  assert.deepEqual(ratingBars({ 5: -2, 4: 1.5, 3: "2" }, 2).map(bar => bar.count), [0, 0, 0, 0, 0], "bad counts are 0");
});

test("basedOnText uses the singular for one rating", () => {
  assert.equal(basedOnText(1), "Based on 1 rating");
  assert.equal(basedOnText(12), "Based on 12 ratings");
});

test("initials takes the first letters of the first and last word", () => {
  assert.equal(initials("Ayşe Kaya"), "AK");
  assert.equal(initials("ali veli can"), "AC");
  assert.equal(initials("  irem "), "İ", "Turkish capitals");
  assert.equal(initials(""), "?");
  assert.equal(initials(null), "?");
});

test("characterCount counts against 2000", () => {
  assert.equal(COMMENT_MAX, 2000);
  assert.equal(characterCount(""), "0 / 2000");
  assert.equal(characterCount("hello"), "5 / 2000");
  assert.equal(characterCount(undefined), "0 / 2000");
});

test("reviewDate writes a short English date and nothing for a bad one", () => {
  assert.equal(reviewDate("2026-12-07T12:00:00Z"), "7 Dec 2026");
  assert.equal(reviewDate("not a date"), "");
});
