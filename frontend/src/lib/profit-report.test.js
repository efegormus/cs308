import test from "node:test";
import assert from "node:assert/strict";
import {
  CHART_GAP, HALO_RADIUS, chartFrame, chartScales, chartSummary, dayLabels, fetchProfitReport, isProfitReport, labelHidden, labelledDays,
  MIN_TREND_DAYS, hasTrend, monotonePath, monotoneSegments, nearestDayIndex, niceTicks, pillTop, profitHighlights, profitPeriod,
  salesDayCount, stackedPaths, tooltipPosition
} from "./profit-report.js";

const day = (date, revenue, cost) => ({ date, revenue, cost, profit: Math.round((revenue - cost) * 100) / 100 });
const report = {
  from: "2026-11-09T00:00:00+00:00", to: "2026-11-12T00:00:00+00:00", currencyCode: "TRY", revenue: 200, cost: 120, profit: 80,
  days: [day("2026-11-09", 300, 180), day("2026-11-10", -100, -60), day("2026-11-11", 0, 0)]
};

test("a report is valid when its days add up to its totals and profit = revenue - cost", () => {
  assert.equal(isProfitReport(report), true);
  assert.equal(isProfitReport({ ...report, revenue: 201 }), false);
  assert.equal(isProfitReport({ ...report, days: [{ ...report.days[0], profit: 1 }, ...report.days.slice(1)] }), false);
});

test("a report needs ordered, real days", () => {
  assert.equal(isProfitReport({ ...report, days: [] }), false);
  assert.equal(isProfitReport({ ...report, days: [...report.days].reverse() }), false);
  assert.equal(isProfitReport({ ...report, days: [{ ...report.days[0], date: "09-11-2026" }] }), false);
  assert.equal(isProfitReport({ ...report, days: [report.days[0], report.days[0]] }), false);
  assert.equal(isProfitReport({ ...report, from: "later" }), false);
});

test("profitPeriod is the last 30 UTC days up to the end of today, half-open", () => {
  const { from, to } = profitPeriod(new Date("2026-11-27T22:30:00Z"));
  assert.equal(from, "2026-10-29T00:00:00.000Z");
  assert.equal(to, "2026-11-28T00:00:00.000Z");
  assert.equal((Date.parse(to) - Date.parse(from)) / 86400000, 30);
});

test("fetchProfitReport reads the report endpoint and validates it", async t => {
  t.mock.method(globalThis, "fetch", async (path, init) => {
    assert.equal(path, "/api/sales/reports/profit?from=2026-11-09T00%3A00%3A00.000Z&to=2026-11-12T00%3A00%3A00.000Z");
    assert.deepEqual(init.headers, { Accept: "application/json" });
    return Response.json(report);
  });
  assert.deepEqual(await fetchProfitReport({ from: "2026-11-09T00:00:00.000Z", to: "2026-11-12T00:00:00.000Z" }), report);
});

test("fetchProfitReport reports the status of a failure and rejects a bad body", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 403 }));
  await assert.rejects(fetchProfitReport({ from: "a", to: "b" }), { status: 403 });
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => Response.json({ ...report, profit: 0 }));
  await assert.rejects(fetchProfitReport({ from: "a", to: "b" }), { kind: "invalid-response" });
});

test("niceTicks are round, ascending and always include zero", () => {
  assert.deepEqual(niceTicks(0, 300), [0, 100, 200, 300]);
  assert.deepEqual(niceTicks(-100, 300), [-100, 0, 100, 200, 300]);
  assert.deepEqual(niceTicks(0, 0), [0, 1]);
  assert.ok(niceTicks(12, 87).includes(0));
  const ticks = niceTicks(-3.2, 9.7);
  assert.deepEqual([...ticks].sort((a, b) => a - b), ticks);
  assert.ok(ticks[0] <= -3.2 && ticks[ticks.length - 1] >= 9.7);
});

test("chartScales maps the first and last day to the plot edges and zero inside the plot", () => {
  const scales = chartScales(report.days, { width: 400, height: 200 });
  assert.equal(scales.x(0), scales.left);
  assert.equal(scales.x(2), scales.left + scales.plotWidth);
  assert.ok(scales.y(0) > scales.top && scales.y(0) < scales.top + scales.plotHeight); // negative values need room below zero
  assert.ok(scales.y(300) < scales.y(0));
});

test("a single day is drawn in the middle", () => {
  const scales = chartScales([day("2026-11-09", 10, 5)], { width: 400, height: 200 });
  assert.equal(scales.x(0), scales.left + scales.plotWidth / 2);
});

// The y values of the "C x1 y1 x2 y2 x y" segments of a path, control points included.
const segmentYs = path => [...path.matchAll(/C([^C]+)/g)].map(match => match[1].trim().split(/\s+/).map(Number))
  .map(([, y1, , y2, , y]) => [y1, y2, y]);

test("niceTicks can use 2.5 steps for about five rows", () => {
  assert.deepEqual(niceTicks(0, 1077500, 6, [1, 2, 2.5, 5, 10]), [0, 250000, 500000, 750000, 1000000, 1250000]);
  assert.deepEqual(niceTicks(0, 1077500), [0, 500000, 1000000, 1500000]);
});

test("the monotone curve passes through every point and never overshoots between two of them", () => {
  const points = [[0, 100], [10, 100], [20, 20], [30, 100], [40, 100], [50, 60], [60, 0]];
  const path = monotonePath(points);
  assert.ok(path.startsWith("M0 100 C"));
  const segments = segmentYs(path);
  assert.equal(segments.length, points.length - 1);
  segments.forEach(([y1, y2, y], index) => {
    const low = Math.min(points[index][1], points[index + 1][1]);
    const high = Math.max(points[index][1], points[index + 1][1]);
    assert.equal(y, points[index + 1][1]);
    for (const control of [y1, y2]) assert.ok(control >= low - 1e-9 && control <= high + 1e-9, `segment ${index}: ${control}`);
  });
});

test("zero days stay flat on zero next to a sale (y grows downwards: zero is the largest y)", () => {
  const zero = 200;
  const points = [[0, zero], [10, zero], [20, 40], [30, zero], [40, zero]];
  for (const [y1, y2, y] of segmentYs(monotonePath(points))) {
    assert.ok(Math.max(y1, y2, y) <= zero, "never below the zero line");
  }
  assert.deepEqual(segmentYs(monotonePath([[0, zero], [10, zero]])), [[zero, zero, zero]]);
});

test("one point is a bare move, two points a single segment, none nothing", () => {
  assert.equal(monotonePath([[5, 7]]), "M5 7");
  assert.equal(monotoneSegments([[5, 7]]), "");
  assert.equal(monotonePath([]), "");
  assert.equal(segmentYs(monotonePath([[0, 0], [30, 90]])).length, 1);
  assert.equal(monotonePath([[0, 0], [30, 90]]), "M0 0 C10 30 20 60 30 90");
});

test("the stacked bands share the cost line and close on the zero line", () => {
  const days = [day("2026-11-09", 300, 180), day("2026-11-10", 0, 0), day("2026-11-11", 120, 60)];
  const scales = chartScales(days, { width: 400, height: 200, left: 50, right: 10, top: 10, bottom: 30 });
  const paths = stackedPaths(days, scales);
  const zero = Math.round(scales.y(0) * 10) / 10;
  assert.ok(paths.costArea.startsWith(paths.costLine));
  assert.ok(paths.costArea.endsWith(`L390 ${zero} L50 ${zero} Z`));
  assert.ok(paths.profitArea.startsWith(paths.revenueLine));
  assert.ok(paths.profitArea.endsWith(" Z"));
  // The profit band's lower edge is the cost line walked backwards: it ends at the first cost point.
  assert.ok(paths.profitArea.includes(`50 ${Math.round(scales.y(180) * 10) / 10} Z`));
  assert.ok(paths.aboveCost.endsWith(`L390 10 L50 10 Z`));
});

test("a single day still draws without errors", () => {
  const days = [day("2026-11-09", 10, 5)];
  const paths = stackedPaths(days, chartScales(days, { width: 400, height: 200 }));
  assert.match(paths.revenueLine, /^M\S+ \S+$/);
});

test("the frame is compact under 448px of chart width, with a fixed height", () => {
  assert.deepEqual(chartFrame(900), { compact: false, width: 900, height: 300, left: 64, right: 12, top: 12, bottom: 52, labels: 5 });
  assert.equal(chartFrame(447).compact, true);
  assert.equal(chartFrame(320).height, 220);
  assert.equal(chartFrame(300).labels, 3);
});

test("the date pill keeps 8px under the halo of a point on the zero line", () => {
  assert.equal(HALO_RADIUS, 14);
  assert.equal(CHART_GAP, 8);
  assert.equal(pillTop(236), 258);
  assert.ok(pillTop(236) - (236 + HALO_RADIUS) >= 8);
});

test("the hover box sits right of the crosshair, flips left near the edge and stays 8px above the pill", () => {
  const box = { width: 800, boxWidth: 190, boxHeight: 130, pill: 258 };
  assert.deepEqual(tooltipPosition({ ...box, x: 100, anchorY: 120 }), { left: 116, top: 80 });
  assert.deepEqual(tooltipPosition({ ...box, x: 700, anchorY: 120 }), { left: 494, top: 80 });
  // A point near the bottom: the box is clamped so its bottom is 8px above the pill.
  assert.deepEqual(tooltipPosition({ ...box, x: 100, anchorY: 236 }), { left: 116, top: 120 });
  assert.equal(tooltipPosition({ ...box, x: 100, anchorY: 236 }).top + box.boxHeight, box.pill - 8);
  assert.equal(tooltipPosition({ ...box, x: 100, anchorY: 10 }).top, 0);
  assert.equal(tooltipPosition({ ...box, width: 150, x: 20, anchorY: 50 }).left, 0);
});

test("an axis label fades only while the crosshair is near it", () => {
  assert.equal(labelHidden(100, 130), true);
  assert.equal(labelHidden(100, 160), false);
  assert.equal(labelHidden(100, null), false);
});

test("the summary names the period, the totals and the best day", () => {
  assert.equal(chartSummary(report).replace(/\s/g, " "),
    "Stacked area chart of net revenue per day from 09.11 to 11.11, split into cost and profit. Net revenue ₺200,00, cost ₺120,00, "
    + "profit ₺80,00. Best day 09.11. Use the left and right arrow keys to read a day; the same numbers are in the table below.");
  const quiet = { ...report, revenue: 0, cost: 0, profit: 0, days: [day("2026-11-09", 0, 0)] };
  assert.match(chartSummary(quiet), /No sales in this period\./);
});

test("nearestDayIndex snaps the pointer to a day and clamps at the ends", () => {
  const scales = chartScales(report.days, { width: 400, height: 200 });
  assert.equal(nearestDayIndex(report.days, scales.x(1) + 3, scales), 1);
  assert.equal(nearestDayIndex(report.days, -50, scales), 0);
  assert.equal(nearestDayIndex(report.days, 9999, scales), 2);
});

test("labelledDays keeps the first and last day and at most the limit", () => {
  assert.deepEqual(labelledDays(3), [0, 1, 2]);
  const many = labelledDays(30);
  assert.equal(many[0], 0);
  assert.equal(many[many.length - 1], 29);
  assert.ok(many.length <= 7);
});

test("a label that would touch the last day is left out", () => {
  assert.deepEqual(labelledDays(4, 3), [0, 3]);
  assert.deepEqual(labelledDays(30, 5), [0, 8, 16, 24, 29]);
  assert.deepEqual(labelledDays(366, 5), [0, 92, 184, 276, 365]);
});

test("days carry the year only when the report runs over a new year (SCRUM-249)", () => {
  const days = [day("2025-12-31", 10, 5), day("2026-01-01", 0, 0)];
  assert.equal(dayLabels(days)("2026-01-01"), "01.01.2026");
  assert.equal(dayLabels(report.days)("2026-11-09"), "09.11");
  assert.match(chartSummary({ ...report, days }), /from 31\.12\.2025 to 01\.01\.2026/);
});

test("a trend needs at least three days with sales; one or two days are one spike (SCRUM-191)", () => {
  const quiet = day => (date => ({ date, revenue: 0, cost: 0, profit: 0 }))(day);
  const dates = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"];
  assert.equal(MIN_TREND_DAYS, 3);
  assert.equal(salesDayCount(dates.map(quiet)), 0);
  assert.equal(hasTrend(dates.map(quiet)), false);
  const one = [day("2026-11-01", 500, 250), ...dates.slice(1).map(quiet)];
  assert.equal(salesDayCount(one), 1);
  assert.equal(hasTrend(one), false);
  const two = [day("2026-11-01", 500, 250), day("2026-11-02", 100, 50), ...dates.slice(2).map(quiet)];
  assert.equal(hasTrend(two), false);
  const three = [day("2026-11-01", 500, 250), day("2026-11-02", 100, 50), day("2026-11-03", 80, 40), ...dates.slice(3).map(quiet)];
  assert.equal(salesDayCount(three), 3);
  assert.equal(hasTrend(three), true);
  // A refund-only day (cost without revenue) still counts as a day with activity.
  assert.equal(salesDayCount([day("2026-11-01", 0, 30)]), 1);
});

test("profitHighlights picks the best and worst day among days with activity", () => {
  const found = profitHighlights(report.days);
  assert.equal(found.best.date, "2026-11-09");
  assert.equal(found.worst.date, "2026-11-10");
  assert.equal(profitHighlights([day("2026-11-09", 0, 0)]), null);
});
