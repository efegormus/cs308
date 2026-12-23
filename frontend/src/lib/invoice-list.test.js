import test from "node:test";
import assert from "node:assert/strict";
import { calendarDay, defaultInvoiceDays, fetchInvoiceList, fetchInvoicePdf, invoicePdfError, invoicePdfUrl, invoiceRange, isInvoiceList, isListOfRange, parsePage } from "./invoice-list.js";

process.env.TZ = "Europe/Istanbul";

const list = () => ({
  from: "2026-11-08T21:00:00Z", to: "2026-11-15T21:00:00Z", currencyCode: "TRY", count: 2, total: 300.5, page: 1, pageSize: 25, totalPages: 1,
  invoices: [
    { orderId: 802, invoiceNumber: "INV-2026-000802", issuedAt: "2026-11-12T10:00:00Z", customerName: "Grace Hopper",
      total: 100.5, currencyCode: "TRY", pdfUrl: "/api/sales/invoices/802" },
    { orderId: 801, invoiceNumber: "INV-2026-000801", issuedAt: "2026-11-09T12:00:00Z", customerName: "Ada Lovelace",
      total: 200, currencyCode: "TRY", pdfUrl: "/api/sales/invoices/801" }
  ]
});

test("the documented invoice list is accepted, also when it is empty or one page of many", () => {
  assert.equal(isInvoiceList(list()), true);
  assert.equal(isInvoiceList({ ...list(), count: 0, total: 0, invoices: [] }), true);
  assert.equal(isInvoiceList({ ...list(), count: 60, total: 9000, page: 3, totalPages: 3 }), true);
  assert.equal(isInvoiceList({ ...list(), count: 60, page: 9, totalPages: 3, invoices: [] }), true);
});

test("a malformed invoice list is refused", () => {
  const row = list().invoices[0];
  for (const change of [{ count: -1 }, { total: "300" }, { page: 0 }, { pageSize: 1 }, { totalPages: null }, { from: "yesterday" }, { invoices: null },
    { count: 1 }, { invoices: [{ ...row, customerName: null }] }, { invoices: [{ ...row, pdfUrl: "https://evil.example/x.pdf" }] },
    { invoices: [{ ...row, orderId: 0 }] }]) {
    assert.equal(isInvoiceList({ ...list(), ...change }), false, JSON.stringify(change));
  }
  assert.equal(isInvoiceList(null), false);
});

test("the picked days become a half-open range from the first local midnight to the one after the last day", () => {
  assert.deepEqual(invoiceRange("2026-11-09", "2026-11-15"), { from: "2026-11-08T21:00:00.000Z", to: "2026-11-15T21:00:00.000Z" });
  assert.deepEqual(invoiceRange("2026-11-09", "2026-11-09"), { from: "2026-11-08T21:00:00.000Z", to: "2026-11-09T21:00:00.000Z" });
});

test("a missing, impossible, reversed or too long range explains itself", () => {
  assert.match(invoiceRange("", "2026-11-15").error, /start and an end/);
  assert.match(invoiceRange("2026-02-30", "2026-03-01").error, /start and an end/);
  assert.match(invoiceRange("2026-11-15", "2026-11-09").error, /on or after/);
  assert.match(invoiceRange("2025-01-01", "2026-11-15").error, /at most 366 days/);
  assert.equal(invoiceRange("2025-11-15", "2026-11-15").error, undefined);
});

test("a refused range names the fields to correct", () => {
  assert.deepEqual(invoiceRange("abc", "2026-11-15").fields, ["from"]);
  assert.deepEqual(invoiceRange("2026-11-15", "").fields, ["to"]);
  assert.deepEqual(invoiceRange("2026-02-30", "x").fields, ["from", "to"]);
  assert.deepEqual(invoiceRange("2026-11-15", "2026-11-09").fields, ["from", "to"]);
});

test("a day from the address is kept only when a date field can show it", () => {
  assert.equal(calendarDay("2026-11-15"), "2026-11-15");
  for (const value of ["2026-02-30", "abc", "", null, "2026-1-5"]) assert.equal(calendarDay(value), "", String(value));
});

test("a day with a clock change is still one whole local day", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    // 8 March 2026 has 23 hours there, 1 November 2026 has 25.
    assert.deepEqual(invoiceRange("2026-03-08", "2026-03-08"), { from: "2026-03-08T05:00:00.000Z", to: "2026-03-09T04:00:00.000Z" });
    assert.deepEqual(invoiceRange("2026-11-01", "2026-11-01"), { from: "2026-11-01T04:00:00.000Z", to: "2026-11-02T05:00:00.000Z" });
  } finally { process.env.TZ = zone; }
});

test("a list is shown only under the dates it was loaded for", () => {
  const range = { from: "2026-11-08T21:00:00.000Z", to: "2026-11-15T21:00:00.000Z" };
  assert.equal(isListOfRange(list(), range), true);
  assert.equal(isListOfRange(list(), { ...range, to: "2026-11-16T21:00:00.000Z" }), false);
  assert.equal(isListOfRange(null, range), false);
  assert.equal(isListOfRange(list(), { error: "no", fields: [] }), false);
});

test("the default filter is the last 30 days with today", () => {
  assert.deepEqual(defaultInvoiceDays(new Date("2026-12-04T10:00:00Z")), { from: "2026-11-05", to: "2026-12-04" });
});

test("a page from the address is a whole number from 1, anything else is page 1", () => {
  assert.equal(parsePage("2"), 2);
  assert.equal(parsePage("9999"), 9999);
  for (const value of [null, "", "0", "-1", "1.5", "abc", "02", "10000"]) assert.equal(parsePage(value), 1, value);
});

test("the PDF address is the sales manager's invoice download", () => {
  assert.equal(invoicePdfUrl(801), "/api/sales/invoices/801");
});

test("fetchInvoicePdf asks for the row's own PDF and passes a failure on", async t => {
  const calls = [];
  const pdf = () => new Response(new Uint8Array([37, 80, 68, 70]), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=INV-2026-000801.pdf" } });
  let answer = pdf;
  t.mock.method(globalThis, "fetch", async url => { calls.push(url); return answer(); });
  assert.equal((await fetchInvoicePdf(801, { inline: true })).blob.size, 4);
  assert.equal((await fetchInvoicePdf(801)).fileName, "INV-2026-000801.pdf");
  assert.deepEqual(calls, ["/api/sales/invoices/801?inline=true", "/api/sales/invoices/801"]);
  for (const status of [401, 404, 500]) {
    answer = () => new Response(null, { status });
    await assert.rejects(fetchInvoicePdf(801), error => error.status === status);
  }
  await assert.rejects(fetchInvoicePdf(0), { kind: "invalid-request" });
});

test("a PDF that cannot be opened is explained with its invoice number", () => {
  const number = "INV-2026-000801";
  assert.match(invoicePdfError({ status: 404 }, number), /INV-2026-000801 was not found/);
  assert.match(invoicePdfError({ status: 401 }, number), /session ended/);
  assert.match(invoicePdfError({ status: 403 }, number), /Only sales managers/);
  assert.match(invoicePdfError({ kind: "popup-blocked" }, number), /blocked the new tab for invoice INV-2026-000801/);
  assert.match(invoicePdfError({ kind: "print-blocked" }, number), /could not print invoice INV-2026-000801. Use Open/);
  assert.match(invoicePdfError({ kind: "invalid-response" }, number), /could not be read/);
  assert.match(invoicePdfError({ status: 500 }, number), /could not be completed/);
});

test("fetchInvoiceList sends the range and refuses an unexpected body", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(url);
    return { ok: true, json: async () => calls.length === 1 ? list() : { invoices: "nope" } };
  });
  const range = { from: "2026-11-08T21:00:00.000Z", to: "2026-11-15T21:00:00.000Z" };
  assert.deepEqual(await fetchInvoiceList(range), list());
  assert.equal(calls[0], `/api/sales/invoices?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}&page=1`);
  await fetchInvoiceList({ ...range, page: 3 }).catch(() => {});
  assert.match(calls[1], /&page=3$/);
  await assert.rejects(fetchInvoiceList(range), { kind: "invalid-response" });
});

test("fetchInvoiceList passes the status of a failed request on", async t => {
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 400, headers: new Headers() }));
  await assert.rejects(fetchInvoiceList({ from: "a", to: "b" }), error => error.status === 400);
});
