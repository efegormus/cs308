import test from "node:test";
import assert from "node:assert/strict";
import { groupInvoicesByDay, invoiceSummary } from "./invoice-groups.js";

const invoice = (orderId, issuedAt, total) => ({ orderId, invoiceNumber: `INV-2026-${String(orderId).padStart(6, "0")}`, issuedAt, total, currencyCode: "TRY" });
const invoices = [
  invoice(28, "2026-11-28T16:51:31Z", 29000),
  invoice(27, "2026-11-28T16:51:18Z", 86000),
  invoice(26, "2026-11-27T22:30:00Z", 29000.1),
  invoice(25, "2026-11-27T15:16:28Z", 86000.2)
];

test("the summary counts invoices and adds totals in cents", () => {
  assert.deepEqual(invoiceSummary(invoices), { count: 4, total: 230000.3 });
  assert.deepEqual(invoiceSummary([]), { count: 0, total: 0 });
});

test("invoices are grouped by the manager's calendar day, newest first, with a count and total per day", () => {
  const groups = groupInvoicesByDay(invoices, { timeZone: "Europe/Istanbul" });
  // 22:30 UTC on the 27th is already the 28th in Istanbul.
  assert.deepEqual(groups.map(group => [group.key, group.label, group.count, group.total]), [
    ["2026-11-28", "28 Nov 2026", 3, 144000.1],
    ["2026-11-27", "27 Nov 2026", 1, 86000.2]
  ]);
  assert.deepEqual(groups[0].invoices.map(item => item.orderId), [28, 27, 26]);
});

test("the day depends on the time zone", () => {
  const groups = groupInvoicesByDay(invoices, { timeZone: "UTC" });
  assert.deepEqual(groups.map(group => group.count), [2, 2]);
});

test("no invoices, no groups", () => {
  assert.deepEqual(groupInvoicesByDay([], { timeZone: "UTC" }), []);
});
