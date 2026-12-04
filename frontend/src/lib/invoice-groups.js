// Invoices grouped by day for the sales manager's Invoices screen (SCRUM-172). Pure, so Node can test it.
// A day is the manager's own calendar day (the browser's time zone, the same as the times shown on each row);
// tests pass a time zone. The input order is kept: the dashboard lists invoices newest first.
import { dayKey, formatDay } from "./admin-format.js";

const cents = value => Math.round(value * 100);

/** The count and the total of a list of invoices, the total added in cents so it never drifts. */
export function invoiceSummary(invoices) {
  return { count: invoices.length, total: invoices.reduce((sum, invoice) => sum + cents(invoice.total), 0) / 100 };
}

/** [{ key: "2026-11-28", label: "28 Nov 2026", count, total, invoices }] in the order the days first appear. */
export function groupInvoicesByDay(invoices, { timeZone } = {}) {
  const groups = new Map();
  for (const invoice of invoices) {
    const key = dayKey(invoice.issuedAt, timeZone);
    if (!groups.has(key)) groups.set(key, { key, label: formatDay(invoice.issuedAt, timeZone), invoices: [] });
    groups.get(key).invoices.push(invoice);
  }
  return [...groups.values()].map(group => ({ ...group, ...invoiceSummary(group.invoices) }));
}
