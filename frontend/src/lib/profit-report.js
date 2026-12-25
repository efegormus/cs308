// Client and chart geometry for the revenue / cost / profit chart (SCRUM-87, redrawn as a stacked area chart in
// SCRUM-172; API: docs/profit-report-api.md, SCRUM-152). Pure, so Node can test it. Responses are checked before they
// are drawn; nothing from an error body is forwarded.
import { formatDay, formatMoney, formatShortDay, utcDay } from "./admin-format.js";
const text = value => typeof value === "string";
const amount = value => Number.isFinite(value);
const instant = value => text(value) && Number.isFinite(Date.parse(value));
const isoDay = value => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));

export const PROFIT_DAYS = 30;
const cents = value => Math.round(value * 100);

export const isProfitDay = value => isoDay(value?.date) && amount(value.revenue) && amount(value.cost) && amount(value.profit)
  && cents(value.revenue) - cents(value.cost) === cents(value.profit);

/** The report as the API returns it: days in order, and totals that equal the sum of the days. */
export function isProfitReport(value) {
  if (!(instant(value?.from) && instant(value.to) && text(value.currencyCode)
    && amount(value.revenue) && amount(value.cost) && amount(value.profit)
    && Array.isArray(value.days) && value.days.length > 0 && value.days.length <= 367 && value.days.every(isProfitDay))) return false;
  const inOrder = value.days.every((day, index) => index === 0 || day.date > value.days[index - 1].date);
  const sum = key => value.days.reduce((total, day) => total + cents(day[key]), 0);
  return inOrder && sum("revenue") === cents(value.revenue) && sum("cost") === cents(value.cost) && sum("profit") === cents(value.profit);
}

/** The last `days` UTC days including today, as the half-open range the API expects: [midnight, next midnight). */
export function profitPeriod(now = new Date(), days = PROFIT_DAYS) {
  const dayMs = 24 * 60 * 60 * 1000;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { from: new Date(today - (days - 1) * dayMs).toISOString(), to: new Date(today + dayMs).toISOString() };
}

export async function fetchProfitReport({ from, to, signal } = {}) {
  signal?.throwIfAborted();
  const query = new URLSearchParams({ from, to });
  const response = await fetch(`/api/sales/reports/profit?${query}`, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw { status: response.status, headers: response.headers };
  let data;
  try { data = await response.json(); } catch { throw { kind: "invalid-response" }; }
  if (!isProfitReport(data)) throw { kind: "invalid-response" };
  return data;
}

/**
 * Round axis values (by default 1, 2 or 5 times a power of ten) that cover [min, max] and always include 0. `factors`
 * may add 2.5, which gives the sales chart about five rows for most ranges.
 */
export function niceTicks(min, max, target = 5, factors = [1, 2, 5, 10]) {
  const low = Math.min(min, 0);
  const high = Math.max(max, 0);
  if (low === high) return [0, 1];
  const rough = (high - low) / Math.max(1, target - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = factors.map(factor => factor * magnitude).find(candidate => candidate >= rough);
  const ticks = [];
  for (let value = Math.floor(low / step) * step; value <= Math.ceil(high / step) * step + step / 1e6; value += step) {
    ticks.push(Math.round(value / step) * step);
  }
  return ticks;
}

export const SERIES = Object.freeze([
  { key: "revenue", label: "Revenue" },
  { key: "cost", label: "Cost" },
  { key: "profit", label: "Profit" }
]);

/** Scales for an SVG of the given size: x by day index, y by the ticks that cover every series. */
export function chartScales(days, { width, height, left = 56, right = 16, top = 12, bottom = 28, target = 5, factors }) {
  const values = days.flatMap(day => SERIES.map(series => day[series.key]));
  const ticks = niceTicks(Math.min(...values), Math.max(...values), target, factors);
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  return {
    ticks, left, right, top, bottom, plotWidth, plotHeight,
    x: index => left + (days.length === 1 ? plotWidth / 2 : (index / (days.length - 1)) * plotWidth),
    y: value => top + (1 - (value - low) / (high - low)) * plotHeight
  };
}

const r1 = value => Math.round(value * 10) / 10;

/**
 * The cubic Bézier segments ("C ...") of a monotone curve through points [[x, y], ...] (Fritsch–Carlson). Between two
 * points the curve never rises above or dips below them, so a run of zero days stays flat on zero and a sale next to a
 * quiet day never pulls the line below zero. Works with x going backwards too (for the lower edge of a band).
 */
export function monotoneSegments(points) {
  const count = points.length;
  if (count < 2) return "";
  const dx = [];
  const slope = [];
  for (let index = 0; index < count - 1; index++) {
    dx.push(points[index + 1][0] - points[index][0]);
    slope.push((points[index + 1][1] - points[index][1]) / dx[index]);
  }
  const tangent = [slope[0]];
  for (let index = 1; index < count - 1; index++) {
    tangent.push(slope[index - 1] * slope[index] <= 0 ? 0 : (slope[index - 1] + slope[index]) / 2);
  }
  tangent.push(slope[count - 2]);
  for (let index = 0; index < count - 1; index++) {
    if (slope[index] === 0) { tangent[index] = 0; tangent[index + 1] = 0; continue; }
    const a = tangent[index] / slope[index];
    const b = tangent[index + 1] / slope[index];
    const length = a * a + b * b;
    if (length > 9) {
      const t = 3 / Math.sqrt(length);
      tangent[index] = t * a * slope[index];
      tangent[index + 1] = t * b * slope[index];
    }
  }
  let path = "";
  for (let index = 0; index < count - 1; index++) {
    const [x0, y0] = points[index];
    const [x1, y1] = points[index + 1];
    const third = dx[index] / 3;
    path += ` C${r1(x0 + third)} ${r1(y0 + tangent[index] * third)} ${r1(x1 - third)} ${r1(y1 - tangent[index + 1] * third)} ${r1(x1)} ${r1(y1)}`;
  }
  return path;
}

/** The whole monotone line: "M x y" and its segments. One point is just "M x y"; none is "". */
export function monotonePath(points) {
  if (points.length === 0) return "";
  return `M${r1(points[0][0])} ${r1(points[0][1])}${monotoneSegments(points)}`;
}

/**
 * The stacked chart's paths. The cost band runs from zero to the cost line; the profit band sits between the cost line
 * and the revenue line (revenue = cost + profit, so its top edge is net revenue). The profit band is drawn only where
 * it lies above the cost line (`aboveCost` is the clip for that): on a loss day revenue drops under the cost edge and
 * no green shows. Bands never overlap.
 */
export function stackedPaths(days, scales) {
  const points = key => days.map((day, index) => [scales.x(index), scales.y(day[key])]);
  const cost = points("cost");
  const revenue = points("revenue");
  const zero = r1(scales.y(0));
  const first = r1(cost[0][0]);
  const last = r1(cost[cost.length - 1][0]);
  const reversedCost = [...cost].reverse();
  return {
    costLine: monotonePath(cost),
    revenueLine: monotonePath(revenue),
    costArea: `${monotonePath(cost)} L${last} ${zero} L${first} ${zero} Z`,
    profitArea: `${monotonePath(revenue)} L${r1(reversedCost[0][0])} ${r1(reversedCost[0][1])}${monotoneSegments(reversedCost)} Z`,
    aboveCost: `${monotonePath(cost)} L${last} ${r1(scales.top)} L${first} ${r1(scales.top)} Z`
  };
}

/** The sales chart's frame: wide, or compact under 448px of chart width (a 480px screen or less). */
export function chartFrame(width) {
  const compact = width < 448;
  return compact
    ? { compact, width, height: 220, left: 48, right: 8, top: 12, bottom: 44, labels: 3 }
    : { compact, width, height: 300, left: 64, right: 12, top: 12, bottom: 52, labels: 5 };
}

/** The radius of the halo around a hovered point, and the gaps the chart keeps around it. */
export const HALO_RADIUS = 14;
export const CHART_GAP = 8;

/** The top of the date pill under the plot: at least 8px under the halo of a point on the plot's bottom edge. */
export function pillTop(plotBottom) {
  return plotBottom + HALO_RADIUS + CHART_GAP;
}

/**
 * Where the hover box goes, in pixels inside the plot: 16px right of the crosshair, or left of it when it would not
 * fit; vertically near the revenue point but with its bottom at least 8px above the date pill.
 */
export function tooltipPosition({ x, anchorY, width, boxWidth, boxHeight, pill }) {
  const right = x + 16;
  const left = right + boxWidth > width ? Math.max(0, x - 16 - boxWidth) : right;
  const lowest = pill - CHART_GAP - boxHeight;
  return { left, top: Math.max(0, Math.min(anchorY - 40, lowest)) };
}

/** An x-axis label fades out while the date pill is near it, so the two never sit on top of each other. */
export function labelHidden(labelX, crosshairX, reach = 55) {
  return crosshairX !== null && Math.abs(labelX - crosshairX) < reach;
}

/** Writes a report day: "28.11", or "28.11.2026" when the report runs over a new year and the year is not clear (SCRUM-249). */
export function dayLabels(days) {
  const format = days.length && days[0].date.slice(0, 4) !== days[days.length - 1].date.slice(0, 4) ? formatDay : formatShortDay;
  return date => format(utcDay(date), "UTC");
}

/** The chart's text alternative: the period, the totals and the best day. */
export function chartSummary(report) {
  const days = report.days;
  const label = dayLabels(days);
  const first = label(days[0].date);
  const last = label(days[days.length - 1].date);
  const best = profitHighlights(days);
  return `Stacked area chart of net revenue per day from ${first} to ${last}, split into cost and profit. `
    + `Net revenue ${formatMoney(report.revenue)}, cost ${formatMoney(report.cost)}, profit ${formatMoney(report.profit)}.`
    + (best ? ` Best day ${label(best.best.date)}.` : " No sales in this period.")
    + " Use the left and right arrow keys to read a day; the same numbers are in the table below.";
}

/** The day nearest to a pointer x position (in SVG units), so a hover or a key press picks one column. */
export function nearestDayIndex(days, pointerX, scales) {
  if (days.length === 1) return 0;
  const raw = Math.round(((pointerX - scales.left) / scales.plotWidth) * (days.length - 1));
  return Math.min(days.length - 1, Math.max(0, raw));
}

/** Which days get an x-axis label, at most `limit`, always the first and last; one that would touch the last is left out. */
export function labelledDays(count, limit = 6) {
  if (count <= limit) return Array.from({ length: count }, (_, index) => index);
  const step = Math.ceil((count - 1) / (limit - 1));
  const indexes = [];
  for (let index = 0; index < count - 1; index += step) indexes.push(index);
  if (count - 1 - indexes[indexes.length - 1] <= step / 2) indexes.pop();
  indexes.push(count - 1);
  return indexes;
}

/** Fewer days with sales than this and a line or area chart is one spike, not a trend (SCRUM-191). */
export const MIN_TREND_DAYS = 3;

/** How many days of the period had any sales. */
export function salesDayCount(days) {
  return days.filter(day => day.revenue !== 0 || day.cost !== 0).length;
}

/** Whether there are enough days with sales to draw a trend line or chart. */
export function hasTrend(days) {
  return salesDayCount(days) >= MIN_TREND_DAYS;
}

/** The headline of the period: the best and worst profit day, or null when no day had any sales. */
export function profitHighlights(days) {
  const active = days.filter(day => day.revenue !== 0 || day.cost !== 0);
  if (active.length === 0) return null;
  const best = active.reduce((a, b) => b.profit > a.profit ? b : a);
  const worst = active.reduce((a, b) => b.profit < a.profit ? b : a);
  return { best, worst };
}
