import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deliveryInvoiceError, deliveryInvoiceUrl, fetchDeliveryInvoice } from "./delivery-invoice.js";
import { invoiceFileName } from "./invoice-file.js";

const pdf = (headers = {}) => new Response(new Uint8Array([37, 80, 68, 70]), {
  status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename=INV-2026-000801.pdf', ...headers }
});

function withFetch(answer, body) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return typeof answer === "function" ? answer(url) : answer; };
  return Promise.resolve().then(() => body(calls)).finally(() => { globalThis.fetch = original; });
}

test("only the product manager's invoice address of the row's order is used", () => {
  assert.equal(deliveryInvoiceUrl(801), "/api/product-management/invoices/801");
  assert.equal(deliveryInvoiceUrl(801, { inline: true }), "/api/product-management/invoices/801?inline=true");
  for (const bad of [0, -1, 1.5, "801", null, undefined]) assert.throws(() => deliveryInvoiceUrl(bad), JSON.stringify(bad));
});

test("the file name is the invoice number from the header, otherwise one built from the order", () => {
  assert.equal(invoiceFileName("attachment; filename=INV-2026-000801.pdf", 801), "INV-2026-000801.pdf");
  assert.equal(invoiceFileName('inline; filename="INV-2026-000801.pdf"; filename*=UTF-8\'\'INV-2026-000801.pdf', 801), "INV-2026-000801.pdf");
  for (const header of [null, "", "attachment", "attachment; filename=../../etc/passwd", "attachment; filename=INV-1.exe",
    "attachment; filename*=UTF-8''%E0%A4%A.pdf"]) {
    assert.equal(invoiceFileName(header, 801), "invoice-order-801.pdf", String(header));
  }
});

test("view asks for the inline PDF and download for the attachment, both with the session cookie", async () => {
  await withFetch(() => pdf(), async calls => {
    const viewed = await fetchDeliveryInvoice(801, { inline: true });
    const saved = await fetchDeliveryInvoice(801);
    assert.equal(calls[0].url, "/api/product-management/invoices/801?inline=true");
    assert.equal(calls[1].url, "/api/product-management/invoices/801");
    assert.equal(calls[0].init.credentials, "same-origin");
    assert.equal(calls[0].init.headers.Accept, "application/pdf");
    assert.equal(viewed.fileName, "INV-2026-000801.pdf");
    assert.equal(saved.blob.size, 4);
  });
});

test("a missing invoice, an ended session or a wrong role is thrown with its status", async () => {
  for (const status of [404, 401, 403, 503]) {
    await withFetch(new Response(null, { status }), () =>
      assert.rejects(fetchDeliveryInvoice(801), error => error.status === status));
  }
});

test("an answer that is not a PDF is refused instead of being opened", async () => {
  await withFetch(new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } }), () =>
    assert.rejects(fetchDeliveryInvoice(801), { kind: "invalid-response" }));
  await withFetch(new Response(new Uint8Array(), { status: 200, headers: { "Content-Type": "application/pdf" } }), () =>
    assert.rejects(fetchDeliveryInvoice(801), { kind: "invalid-response" }));
});

test("a cancelled request never reaches the server", async () => {
  const controller = new AbortController();
  controller.abort();
  await withFetch(() => pdf(), async calls => {
    await assert.rejects(fetchDeliveryInvoice(801, { signal: controller.signal }), { name: "AbortError" });
    assert.equal(calls.length, 0);
  });
});

test("each failure explains itself and names the order", () => {
  assert.match(deliveryInvoiceError({ status: 404 }, 801), /order #801 is not ready yet/);
  assert.match(deliveryInvoiceError({ status: 401 }, 801), /session ended/);
  assert.match(deliveryInvoiceError({ status: 403 }, 801), /Only product managers/);
  assert.match(deliveryInvoiceError({ kind: "popup-blocked" }, 801), /blocked the new tab for order #801/);
  assert.match(deliveryInvoiceError({ kind: "invalid-response" }, 801), /could not be read/);
  assert.match(deliveryInvoiceError({ status: 503 }, 801), /temporarily unavailable/);
  assert.match(deliveryInvoiceError(new TypeError("fetch failed"), 801), /Could not reach the server/);
});

test("the Deliveries screen puts the invoice buttons on every row and explains invoice errors on that row", () => {
  const page = readFileSync(new URL("../pages/AdminPanelPage.jsx", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../components/admin/DeliveryInvoiceActions.jsx", import.meta.url), "utf8");
  assert.match(page, /key: "action", header: "Actions"/);
  assert.match(page, /<DeliveryInvoiceActions delivery=\{row\}/);
  assert.match(page, /useSessionExpiry\(read\.error, mutation\.error, invoice\?\.error\)/);
  assert.match(actions, /\{problem && <p className="product-invoice-error" role="alert">\{problem\}<\/p>\}/);
  // Real buttons, never disabled while busy (focus stays), and the tab is opened during the click.
  assert.match(actions, /<Button variant="secondary" onClick=\{\(\) => run\("view"\)\}/);
  assert.match(actions, /<Button variant="secondary" onClick=\{\(\) => run\("download"\)\}/);
  assert.doesNotMatch(actions, /\sdisabled=/);
  const hook = readFileSync(new URL("../components/admin/useInvoiceFile.js", import.meta.url), "utf8");
  assert.ok(hook.indexOf("openTab(title)") > 0 && hook.indexOf("openTab(title)") < hook.indexOf("await load("));
  // The removed duplicate deliveries page stays a redirect.
  const old = readFileSync(new URL("../pages/DeliveriesPage.jsx", import.meta.url), "utf8");
  assert.match(old, /<Navigate to="\/manage\/deliveries" replace \/>/);
});
