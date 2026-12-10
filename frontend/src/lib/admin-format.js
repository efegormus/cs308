// The one money format and the one date format of the site (SCRUM-213), shared by the customer pages, the admin panels
// and the invoice PDF (backend InvoiceDocument uses the same shapes). Pure, so Node can test it.
//   money: Turkish lira with kuruş and tr-TR grouping, "₺1.050,00"
//   date:  day.month.year, "07.12.2026"; date and time: "07.12.2026 21:03" (24-hour, no seconds)
// Dates are written in the viewer's local time zone, built from numbers, not from toLocale*, so they never change with
// the browser's language or ICU data. The chart axis keeps its short "₺150K" form because a tick has no room for kuruş.
import { formatPrice } from "./product-display.js";

/** An amount of Turkish lira: "₺1.050,00" (KPIs, chart summaries, tables, the cart: everywhere). */
export function formatMoney(value) {
  return formatPrice(value);
}

const trimmed = (value, digits) => value.toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

/** A chart axis value: "₺1.5M", "₺1.25M", "₺500K", "₺2.5K", "₺750", "₺0"; negatives get a minus sign. */
export function formatAxis(value) {
  const size = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (size >= 1e6) return `${sign}₺${trimmed(size / 1e6, size >= 1e7 ? 0 : 2)}M`;
  if (size >= 1e3) return `${sign}₺${trimmed(size / 1e3, size >= 1e4 ? 0 : 1)}K`;
  return size === 0 ? "₺0" : `${sign}₺${Math.round(size)}`;
}

/** A discount rate (0.1, 0.125) as "10%", "12.5%". The percent sign comes last, everywhere in the panel. */
export function formatRate(rate) {
  return `${Math.round(rate * 10000) / 100}%`;
}

/** The calendar parts of an instant in a time zone (undefined: the browser's own). */
export function dateParts(value, timeZone) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date).map(part => [part.type, part.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute)
  };
}

const pad = number => String(number).padStart(2, "0");

/** "2026-11-28": the day an instant falls on in a time zone, as a sortable key. */
export const dayKey = (value, timeZone) => {
  const { year, month, day } = dateParts(value, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
};
/** "28.11.2026" */
export const formatDay = (value, timeZone) => {
  const { year, month, day } = dateParts(value, timeZone);
  return `${pad(day)}.${pad(month)}.${year}`;
};
/** "28.11" (the year is clear from the surrounding range) */
export const formatShortDay = (value, timeZone) => {
  const { month, day } = dateParts(value, timeZone);
  return `${pad(day)}.${pad(month)}`;
};
/** "27.11.2026" (the chart's day heading; the weekday is not written) */
export const formatWeekdayDay = formatDay;
/** "19:51" (24-hour, no seconds) */
export const formatTime = (value, timeZone) => {
  const { hour, minute } = dateParts(value, timeZone);
  return `${pad(hour)}:${pad(minute)}`;
};
/** "28.11.2026 19:51" */
export const formatDateTime = (value, timeZone) => `${formatDay(value, timeZone)} ${formatTime(value, timeZone)}`;

/** A UTC report day ("2026-11-27") as an instant, for the formats above with timeZone "UTC". */
export const utcDay = isoDay => new Date(`${isoDay}T00:00:00Z`);

/** "1 product", "6 products", "0 invoices". */
export function plural(count, word, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`;
}
