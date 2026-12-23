// The sales manager's invoice list between two days, one page at a time (SCRUM-86, SCRUM-153; API: GET /api/sales/invoices, docs/invoices.md).
// Pure apart from fetch, so Node can test it. The manager picks calendar days in their own time zone; the API gets the
// half-open range [first day 00:00, the day after the last day 00:00) as UTC timestamps.
import { dayKey } from "./admin-format.js";
import { fetchInvoiceFile, invoiceFileError } from "./invoice-file.js";

export const DEFAULT_RANGE_DAYS = 30;
export const MAXIMUM_RANGE_DAYS = 366;

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const id = value => Number.isSafeInteger(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const money = value => Number.isFinite(value) && value >= 0;
const text = value => typeof value === "string";
const instant = value => text(value) && Number.isFinite(Date.parse(value));

const isListedInvoice = value => id(value?.orderId) && text(value.invoiceNumber) && instant(value.issuedAt)
  && text(value.customerName) && money(value.total) && text(value.currencyCode)
  && value.pdfUrl === invoicePdfUrl(value.orderId);

export function isInvoiceList(value) {
  return instant(value?.from) && instant(value.to) && text(value.currencyCode) && count(value.count)
    && money(value.total) && id(value.page) && id(value.pageSize) && id(value.totalPages)
    && Array.isArray(value.invoices) && value.invoices.every(isListedInvoice)
    && value.invoices.length <= Math.min(value.count, value.pageSize);
}

/** A page number from the address (?page=2): a whole number from 1, otherwise page 1. */
export function parsePage(value) {
  return /^[1-9]\d{0,3}$/.test(value ?? "") ? Number(value) : 1;
}

/** The PDF of one invoice for a sales manager. Only this address is used, whatever a response says. */
export function invoicePdfUrl(orderId) {
  return `/api/sales/invoices/${orderId}`;
}

/** Fetches one listed invoice's PDF: { blob, fileName }, or throws { status } or { kind } (invoice-file.js). */
export async function fetchInvoicePdf(orderId, { inline = false, signal } = {}) {
  if (!id(orderId)) throw { kind: "invalid-request" };
  return fetchInvoiceFile(`${invoicePdfUrl(orderId)}${inline ? "?inline=true" : ""}`, orderId, { signal });
}

/** What the sales manager reads under the row when its PDF cannot be opened (SCRUM-260). */
export function invoicePdfError(error, invoiceNumber) {
  return invoiceFileError(error, {
    missing: `The PDF of invoice ${invoiceNumber} was not found. Reload the page and try again.`,
    forbidden: "Only sales managers can open these invoices.",
    blocked: `Your browser blocked the new tab for invoice ${invoiceNumber}. Allow pop-ups for this site or use PDF.`,
    unreadable: `The PDF of invoice ${invoiceNumber} could not be read. Please try again.`,
    unprintable: `Your browser could not print invoice ${invoiceNumber}. Use Open and print it from there.`
  });
}

// A "2026-11-28" day as local midnight, or null when it is not a real calendar day.
function localMidnight(day) {
  const match = DAY_PATTERN.exec(day ?? "");
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const value = new Date(year, month - 1, date);
  return value.getFullYear() === year && value.getMonth() === month - 1 && value.getDate() === date ? value : null;
}

/** The day itself, or "" when it is not a real calendar day, so a date field never gets a value it cannot show. */
export function calendarDay(day) {
  return localMidnight(day) ? day : "";
}

/** Whether a loaded list belongs to this range; the API repeats the range it answered. */
export function isListOfRange(list, range) {
  return !!list && !range.error && Date.parse(list.from) === Date.parse(range.from) && Date.parse(list.to) === Date.parse(range.to);
}

/** The default filter: the last 30 calendar days, today included, as { from, to } "YYYY-MM-DD" days. */
export function defaultInvoiceDays(now = new Date(), days = DEFAULT_RANGE_DAYS) {
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return { from: dayKey(first), to: dayKey(now) };
}

/**
 * Turns the two picked days (both included) into the API's range, or explains what is wrong:
 * { from, to } with ISO UTC timestamps, or { error, fields } with the fields ("from", "to") to correct.
 * Midnights come from the local calendar, not from adding 24 hours, so a day with a clock change (23 or 25 hours) is
 * still one whole day.
 */
export function invoiceRange(fromDay, toDay) {
  const first = localMidnight(fromDay);
  const last = localMidnight(toDay);
  if (!first || !last) return { error: "Choose a start and an end date.", fields: [!first && "from", !last && "to"].filter(Boolean) };
  if (last < first) return { error: "The end date must be on or after the start date.", fields: ["from", "to"] };
  const end = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  if (end - first > MAXIMUM_RANGE_DAYS * 24 * 60 * 60 * 1000) return { error: `Choose at most ${MAXIMUM_RANGE_DAYS} days.`, fields: ["from", "to"] };
  return { from: first.toISOString(), to: end.toISOString() };
}

export async function fetchInvoiceList({ from, to, page = 1, signal } = {}) {
  signal?.throwIfAborted();
  const query = new URLSearchParams({ from, to, page: String(page) });
  const response = await fetch(`/api/sales/invoices?${query}`, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw { status: response.status, headers: response.headers };
  let data;
  try { data = await response.json(); } catch { throw { kind: "invalid-response" }; }
  if (!isInvoiceList(data)) throw { kind: "invalid-response" };
  return data;
}
