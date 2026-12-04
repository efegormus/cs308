import test from "node:test";
import assert from "node:assert/strict";
import { changeText, changeTone, overviewPeriods, parseDays, percentChange } from "./sales-overview.js";

test("the period comes from ?days= and falls back to 30", () => {
  assert.equal(parseDays("7"), 7);
  assert.equal(parseDays("90"), 90);
  assert.equal(parseDays(null), 30);
  assert.equal(parseDays("14"), 30);
  assert.equal(parseDays("7.0"), 30);
  assert.equal(parseDays("abc"), 30);
});

test("the current period is whole UTC days with a Z offset; the previous one has the same length just before", () => {
  const { current, previous } = overviewPeriods(new Date("2026-12-04T10:15:00Z"), 7);
  assert.deepEqual(current, { from: "2026-11-28T00:00:00.000Z", to: "2026-12-05T00:00:00.000Z" });
  assert.deepEqual(previous, { from: "2026-11-21T00:00:00.000Z", to: "2026-11-28T00:00:00.000Z" });
  const thirty = overviewPeriods(new Date("2026-12-04T10:15:00Z"));
  assert.equal((Date.parse(thirty.current.to) - Date.parse(thirty.current.from)) / 86400000, 30);
  assert.equal(thirty.previous.to, thirty.current.from);
  const ninety = overviewPeriods(new Date("2026-12-04T10:15:00Z"), 90);
  assert.equal((Date.parse(ninety.previous.to) - Date.parse(ninety.previous.from)) / 86400000, 90);
});

test("percent change is whole, never divides by zero, and skips negative bases", () => {
  assert.deepEqual(percentChange(112, 100), { kind: "up", percent: 12 });
  assert.deepEqual(percentChange(97, 100), { kind: "down", percent: 3 });
  assert.deepEqual(percentChange(100.2, 100), { kind: "flat", percent: 0 });
  assert.deepEqual(percentChange(50, 0), { kind: "new" });
  assert.equal(percentChange(0, 0), null);
  assert.equal(percentChange(-10, 0), null);
  assert.equal(percentChange(100, -50), null);
  assert.equal(percentChange(NaN, 10), null);
  assert.deepEqual(percentChange(0, 80), { kind: "down", percent: 100 });
});

test("a rise is good, except for refunds, where it is bad", () => {
  assert.equal(changeTone({ kind: "up", percent: 5 }), "good");
  assert.equal(changeTone({ kind: "down", percent: 5 }), "bad");
  assert.equal(changeTone({ kind: "up", percent: 5 }, { higherIsBad: true }), "bad");
  assert.equal(changeTone({ kind: "down", percent: 5 }, { higherIsBad: true }), "good");
  assert.equal(changeTone({ kind: "new" }, { higherIsBad: true }), "bad");
  assert.equal(changeTone({ kind: "flat", percent: 0 }), "neutral");
  assert.equal(changeTone(null), "neutral");
});

test("the badge reads ▲ 12%, ▼ 3%, 0% or New", () => {
  assert.equal(changeText({ kind: "up", percent: 12 }), "▲ 12%");
  assert.equal(changeText({ kind: "down", percent: 3 }), "▼ 3%");
  assert.equal(changeText({ kind: "flat", percent: 0 }), "0%");
  assert.equal(changeText({ kind: "new" }), "New");
  assert.equal(changeText(null), "");
});
