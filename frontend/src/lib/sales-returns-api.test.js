import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { approveReturn, decisionErrorMessage, fetchReturns, isReturnPage, rejectReturn } from "./sales-returns-api.js";

const oldFetch = globalThis.fetch; afterEach(() => { globalThis.fetch = oldFetch; });
const item = { id: 7, orderId: 11, productId: 3, productName: "Phone", customerName: "Ayşe", quantity: 2, unitPrice: 85,
  listUnitPrice: 100, discountRate: 0.15, refundAmount: 170, reason: "Broken", status: "Requested",
  purchasedAt: "2026-11-20T10:00:00Z", requestedAt: "2026-11-27T10:00:00Z", reviewedAt: null, reviewNote: null, refundedAt: null };
const decided = status => ({ request: { ...item, status, reviewedAt: "2026-11-28T10:00:00Z",
  refundedAt: status === "Approved" ? "2026-11-28T10:00:00Z" : null }, alreadyDecided: false,
  stockRestored: status === "Approved" ? 2 : 0, refunded: status === "Approved" ? 170 : 0 });

test("the queue asks for waiting requests by default and checks every row", async () => {
  let url;
  globalThis.fetch = async value => { url = value; return Response.json({ items: [item], nextBeforeId: null }); };
  const page = await fetchReturns();
  assert.equal(url, "/api/sales/returns?beforeId=0&status=Requested");
  assert.equal(page.items[0].refundAmount, 170);
  await fetchReturns({ status: "", beforeId: 9 }).catch(() => {});
  assert.equal(url, "/api/sales/returns?beforeId=9");
  assert.throws(() => fetchReturns({ status: "Lost" }), { status: 400 });
});

test("a page whose cursor does not move backward or whose rows are malformed is rejected", () => {
  assert.equal(isReturnPage({ items: [item], nextBeforeId: null }), true);
  assert.equal(isReturnPage({ items: [item], nextBeforeId: 7 }, 7), false);
  assert.equal(isReturnPage({ items: [{ ...item, customerName: null }], nextBeforeId: null }), false);
  assert.equal(isReturnPage({ items: [{ ...item, status: "Lost" }], nextBeforeId: null }), false);
});

test("approving posts with the CSRF token and needs the Approved answer for the same request", async () => {
  let seen;
  globalThis.fetch = async (url, options) => { seen = { url, options }; return Response.json(decided("Approved")); };
  const result = await approveReturn(7, "token-1");
  assert.equal(seen.url, "/api/sales/returns/7/approve");
  assert.equal(seen.options.method, "POST");
  assert.equal(seen.options.headers["X-CSRF-TOKEN"], "token-1");
  assert.equal(result.refunded, 170);
  globalThis.fetch = async () => Response.json(decided("Rejected"));
  await assert.rejects(approveReturn(7, "t"), { kind: "invalid-response" });
});

test("rejecting sends the trimmed note, or null when it is empty", async () => {
  let body;
  globalThis.fetch = async (_, options) => { body = JSON.parse(options.body); return Response.json(decided("Rejected")); };
  await rejectReturn(7, "  Box opened ", "t");
  assert.deepEqual(body, { note: "Box opened" });
  await rejectReturn(7, "   ", "t");
  assert.deepEqual(body, { note: null });
  assert.throws(() => rejectReturn(7, "x".repeat(501), "t"), { status: 400 });
});

test("an error keeps only the status and each one has its own message", async () => {
  globalThis.fetch = async () => new Response("SECRET", { status: 409 });
  await assert.rejects(approveReturn(7, "t"), error => error.status === 409 && !JSON.stringify(error).includes("SECRET"));
  assert.match(decisionErrorMessage({ status: 409 }), /already made/);
  assert.match(decisionErrorMessage({ status: 404 }), /no longer exists/);
  assert.match(decisionErrorMessage({ status: 403 }), /sales manager/);
  assert.match(decisionErrorMessage({ kind: "invalid-response" }), /could not be saved/);
});
