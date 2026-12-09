import test from "node:test";
import assert from "node:assert/strict";
import { changeNote, changeSpeech, changeText, changeTone, overviewPeriods, parseDays, percentChange, sparklinePath } from "./sales-overview.js";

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
  assert.equal(changeTone({ kind: "flat", percent: 0 }), "neutral");
  assert.equal(changeTone(null), "neutral");
});

test("with no earlier data the badge is neutral, even for refunds, and says so (SCRUM-191)", () => {
  assert.equal(changeTone({ kind: "new" }), "neutral");
  assert.equal(changeTone({ kind: "new" }, { higherIsBad: true }), "neutral");
  assert.equal(changeText({ kind: "new" }), "No earlier data");
  assert.equal(changeNote({ kind: "new" }, 30), "");
});

test("the badge reads ▲ 12%, ▼ 3% or 0%, followed by the period it is compared with", () => {
  assert.equal(changeText({ kind: "up", percent: 12 }), "▲ 12%");
  assert.equal(changeText({ kind: "down", percent: 3 }), "▼ 3%");
  assert.equal(changeText({ kind: "flat", percent: 0 }), "0%");
  assert.equal(changeText(null), "");
  assert.equal(changeNote({ kind: "up", percent: 12 }, 30), "vs prev. 30 days");
  assert.equal(changeNote({ kind: "flat", percent: 0 }, 7), "vs prev. 7 days");
  assert.equal(changeNote(null, 30), "");
});

test("the badge has words for screen readers instead of arrows", () => {
  assert.equal(changeSpeech({ kind: "up", percent: 12 }, 30), "up 12% on the previous 30 days");
  assert.equal(changeSpeech({ kind: "down", percent: 3 }, 7), "down 3% on the previous 7 days");
  assert.equal(changeSpeech({ kind: "flat", percent: 0 }, 30), "no change on the previous 30 days");
  assert.equal(changeSpeech({ kind: "new" }, 90), "no earlier data: nothing in the previous 90 days");
  assert.equal(changeSpeech(null, 30), "");
});

test("the sparkline fits its box, keeps zero at the bottom and handles one or no value", () => {
  const path = sparklinePath([0, 0, 281500, 0, 1077500, 115000]);
  assert.ok(path.startsWith("M3 27 C"));
  assert.ok(path.endsWith(" 93 " + path.split(" ").at(-1)));
  const ys = [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map(match => Number(match[0])).filter((_, index) => index % 2 === 1);
  assert.ok(Math.min(...ys) >= 3 - 1e-9 && Math.max(...ys) <= 27 + 1e-9);
  assert.equal(sparklinePath([]), "");
  assert.equal(sparklinePath([5]), "M48 3");
  assert.equal(sparklinePath([0, 0]), "M3 27 C33 27 63 27 93 27");
  // A loss day sits below zero, so zero is no longer the bottom edge.
  assert.ok(sparklinePath([100, -100]).startsWith("M3 3 C"));
});


test("a sparse nonzero comparison base does not produce a misleading four-digit trend", () => {
  const sparse = percentChange(4228, 100);
  assert.deepEqual(sparse, { kind: "new", sparse: true });
  assert.equal(changeText(sparse), "No earlier data");
  assert.equal(changeTone(sparse), "neutral");
  assert.equal(changeNote(sparse, 7), "");
  assert.match(changeSpeech(sparse, 7), /too sparse/);
  assert.deepEqual(percentChange(2000, 100), { kind: "up", percent: 1900 });
  assert.deepEqual(percentChange(0, 100), { kind: "down", percent: 100 });
  assert.deepEqual(percentChange(112, 100), { kind: "up", percent: 12 });
});
