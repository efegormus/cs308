// Logic of the sales manager's Overview (SCRUM-172). Pure, so Node can test it.
import { dayKey, formatDay, plural } from "./admin-format.js";
import { monotonePath, profitPeriod } from "./profit-report.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The period chips, in days. 30 is the default and is not written in the URL. */
export const OVERVIEW_PERIODS = Object.freeze([7, 30, 90]);
export const DEFAULT_DAYS = 30;

/** The chosen period from the URL's ?days= value; anything else is the default. */
export function parseDays(value) {
  const days = Number(value);
  return OVERVIEW_PERIODS.includes(days) && String(value) === String(days) ? days : DEFAULT_DAYS;
}

/**
 * The current period, the last `days` UTC days including today, and the previous one of the same length just before
 * it. Both are half-open [from, to) with an explicit "Z" offset. The dashboard and the profit report get the same
 * range, so the Net revenue card and the chart's total agree.
 */
export function overviewPeriods(now = new Date(), days = DEFAULT_DAYS) {
  const current = profitPeriod(now, days);
  const from = Date.parse(current.from);
  return { current, previous: { from: new Date(from - days * DAY_MS).toISOString(), to: current.from } };
}

/** The longest range the dashboard and the profit report accept. */
export const MAXIMUM_RANGE_DAYS = 366;

// A "2026-11-28" day as its UTC midnight in milliseconds, or null when it is not a real calendar day.
function utcMidnight(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "")) return null;
  const value = Date.parse(`${day}T00:00:00Z`);
  // "2026-02-30" may parse as 2 March, so the day must survive the round trip.
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === day ? value : null;
}

/** The day itself, or "" when it is not a real calendar day, so a date field never gets a value it cannot show. */
export function utcCalendarDay(day) {
  return utcMidnight(day) === null ? "" : day;
}

/**
 * Two picked UTC days, both included, as { from, to, days }: the half-open range [first day 00:00Z, the day after the
 * last day 00:00Z). Or { error, fields } with the fields ("from", "to") to correct. The report's days are UTC days, so
 * unlike the invoice list (invoice-list.js) the browser's time zone plays no part here.
 */
export function overviewRange(fromDay, toDay) {
  const first = utcMidnight(fromDay);
  const last = utcMidnight(toDay);
  if (first === null || last === null) {
    return { error: "Choose a start and an end date.", fields: [first === null && "from", last === null && "to"].filter(Boolean) };
  }
  if (last < first) return { error: "The end date must be on or after the start date.", fields: ["from", "to"] };
  const days = (last - first) / DAY_MS + 1;
  if (days > MAXIMUM_RANGE_DAYS) return { error: `Choose at most ${MAXIMUM_RANGE_DAYS} days.`, fields: ["from", "to"] };
  return { from: new Date(first).toISOString(), to: new Date(last + DAY_MS).toISOString(), days };
}

/**
 * The Overview's period from the address. ?from=2026-11-01&to=2026-11-30 is a range the manager picked; otherwise ?days=
 * is one of the chips. { preset, first, last, days, current, previous }: `preset` is the chip or null, `first` and `last`
 * the two UTC days, `previous` the range of the same length just before. A picked range that is not valid is
 * { preset: null, first, last, error, fields } and has nothing to request.
 */
export function overviewPeriod({ from = null, to = null, days = null } = {}, now = new Date()) {
  if (from === null && to === null) {
    const preset = parseDays(days);
    const periods = overviewPeriods(now, preset);
    return { preset, days: preset, ...periods, first: periods.current.from.slice(0, 10), last: dayKey(Date.parse(periods.current.to) - 1, "UTC") };
  }
  const picked = { preset: null, first: from ?? "", last: to ?? "" };
  const range = overviewRange(from, to);
  if (range.error) return { ...picked, ...range };
  const current = { from: range.from, to: range.to };
  return { ...picked, days: range.days, current,
    previous: { from: new Date(Date.parse(range.from) - range.days * DAY_MS).toISOString(), to: range.from } };
}

/** "The last 30 days, 05.11.2026 to 04.12.2026", "12 days, 20.12.2025 to 31.12.2025" or "1 day, 04.12.2026". */
export function periodLabel({ preset, days, first, last }) {
  const start = formatDay(`${first}T00:00:00Z`, "UTC");
  const end = formatDay(`${last}T00:00:00Z`, "UTC");
  return `${preset ? `The last ${plural(days, "day")}` : plural(days, "day")}, ${first === last ? start : `${start} to ${end}`}`;
}

/**
 * How a value moved against the previous period: { kind: "up" | "down" | "flat", percent } with a whole percent,
 * { kind: "new" } when the previous period had nothing and this one has, or null when there is nothing honest to show
 * (both zero, or a previous value below zero, which a percentage cannot be taken of).
 */
export function percentChange(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous < 0) return null;
  if (previous === 0) return current > 0 ? { kind: "new" } : null;
  // A base under 5% of the current value is too sparse for a useful comparison (SCRUM-223).
  if (current > 0 && previous / current < 0.05) return { kind: "new", sparse: true };
  const percent = Math.round((Math.abs(current - previous) / previous) * 100);
  if (percent === 0) return { kind: "flat", percent: 0 };
  return { kind: current > previous ? "up" : "down", percent };
}

/** The badge tone of a change: an increase is good, except for refunds (higherIsBad), where it is bad. */
export function changeTone(change, { higherIsBad = false } = {}) {
  // With no earlier data there is nothing to compare, so the badge is neither good nor bad.
  if (!change || change.kind === "flat" || change.kind === "new") return "neutral";
  return (change.kind === "up") !== higherIsBad ? "good" : "bad";
}

/** The badge text, without the "vs prev. 30 days" part: "▲ 12%", "▼ 3%", "0%", "No earlier data". */
export function changeText(change) {
  if (!change) return "";
  if (change.kind === "new") return "No earlier data";
  if (change.kind === "flat") return "0%";
  return `${change.kind === "up" ? "▲" : "▼"} ${change.percent}%`;
}

/** The small text after the badge: "vs prev. 30 days". Empty when the previous period had no data ("No earlier data" says it). */
export function changeNote(change, days) {
  return !change || change.kind === "new" ? "" : `vs prev. ${plural(days, "day")}`;
}

/** What a screen reader hears for the badge: "up 12% on the previous 30 days". */
export function changeSpeech(change, days) {
  if (!change) return "";
  const period = `the previous ${plural(days, "day")}`;
  const against = `on ${period}`;
  if (change.kind === "new") return change.sparse
    ? `no comparable earlier data: sales in ${period} are too sparse for a percentage`
    : `no earlier data: nothing in ${period}`;
  if (change.kind === "flat") return `no change ${against}`;
  return `${change.kind} ${change.percent}% ${against}`;
}

/**
 * The small trend line of a KPI card: a monotone path through the daily values in a width × height box, with `pad`
 * pixels kept free inside. The scale always includes zero, so a flat month sits on the bottom edge.
 */
export function sparklinePath(values, { width = 96, height = 30, pad = 3 } = {}) {
  if (!values.length) return "";
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const x = index => pad + (values.length === 1 ? (width - 2 * pad) / 2 : (index / (values.length - 1)) * (width - 2 * pad));
  const y = value => pad + (1 - (value - low) / span) * (height - 2 * pad);
  return monotonePath(values.map((value, index) => [x(index), y(value)]));
}
