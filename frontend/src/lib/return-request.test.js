import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { canRequestReturn, fetchMyReturns, isReturnRequest, requestReturn, returnableItems, returnErrorMessage, returnNotes,
  validateReturn } from "./return-request.js";

const oldFetch = globalThis.fetch; afterEach(() => { globalThis.fetch = oldFetch; });
const phone = { productId: 3, name: "Phone", unitPrice: 85, returnable: 2, pending: 0, refunded: 0 };
const order = { orderId: 11, status: "Delivered", canReturn: true, returnDeadline: "2026-12-20T10:00:00Z", returnItems: [phone] };
const answer = { id: 7, orderId: 11, productId: 3, productName: "Phone", customerName: "Ayşe", quantity: 1, unitPrice: 85,
  listUnitPrice: 100, discountRate: 0.15, refundAmount: 85, reason: "Too small", status: "Requested",
  purchasedAt: "2026-11-20T10:00:00Z", requestedAt: "2026-11-27T10:00:00Z", reviewedAt: null, reviewNote: null, refundedAt: null };

test("only a delivered order inside its window offers the products that still have returnable units", () => {
  assert.deepEqual(returnableItems(order), [phone]);
  assert.equal(canRequestReturn(order), true);
  assert.equal(canRequestReturn({ ...order, canReturn: false }), false);
  assert.equal(canRequestReturn({ ...order, status: "InTransit" }), false);
  assert.equal(canRequestReturn({ ...order, returnItems: [{ ...phone, returnable: 0, pending: 2 }] }), false);
  assert.equal(canRequestReturn({ ...order, returnItems: undefined }), false);
  assert.equal(canRequestReturn(undefined), false);
});

test("pending and refunded units are shown as short notes", () => {
  assert.deepEqual(returnNotes({ returnItems: [{ ...phone, pending: 1, refunded: 1 }] }), [
    { key: "3-pending", productId: 3, text: "Return requested: Phone (waiting for approval)" },
    { key: "3-refunded", productId: 3, text: "Refunded: Phone" }
  ]);
  // More than one unit waiting or refunded says how many, after the name.
  assert.deepEqual(returnNotes({ returnItems: [{ ...phone, pending: 2 }] }).map(note => note.text),
    ["Return requested: Phone × 2 (waiting for approval)"]);
  assert.deepEqual(returnNotes({ returnItems: [{ ...phone, refunded: 3 }] }).map(note => note.text), ["Refunded: Phone × 3"]);
  assert.deepEqual(returnNotes({ returnItems: [{ ...phone, pending: 1 }, { ...phone, productId: 4, name: "Case", refunded: 1 }] })
    .map(note => note.key), ["3-pending", "4-refunded"]);
  assert.deepEqual(returnNotes(order), []);
});

test("the form needs a product, at least one unit, at most the returnable units and a short reason", () => {
  const items = [phone];
  assert.deepEqual(validateReturn({ productId: 3, quantity: 2, reason: "" }, items), {});
  assert.ok(validateReturn({ productId: 4, quantity: 1 }, items).productId);
  assert.match(validateReturn({ productId: 3, quantity: 3 }, items).quantity, /at most 2/);
  assert.ok(validateReturn({ productId: 3, quantity: 0 }, items).quantity);
  assert.ok(validateReturn({ productId: 3, quantity: 1, reason: "x".repeat(501) }, items).reason);
});

test("the answer must be the new request of the asked order and product", () => {
  assert.equal(isReturnRequest(answer, 11, 3), true);
  assert.equal(isReturnRequest(answer, 12, 3), false);
  assert.equal(isReturnRequest(answer, 11, 4), false);
  assert.equal(isReturnRequest({ ...answer, status: "Lost" }, 11, 3), false);
  assert.equal(isReturnRequest({ ...answer, refundAmount: -1 }, 11, 3), false);
});

test("requesting posts JSON with the CSRF token to the order's returns", async () => {
  let seen;
  globalThis.fetch = async (url, options) => { seen = { url, options }; return Response.json(answer, { status: 201 }); };
  const result = await requestReturn(11, { productId: 3, quantity: 1, reason: "  Too small " }, "token-1");
  assert.equal(seen.url, "/api/customer/orders/11/returns");
  assert.equal(seen.options.method, "POST");
  assert.equal(seen.options.headers["X-CSRF-TOKEN"], "token-1");
  assert.deepEqual(JSON.parse(seen.options.body), { productId: 3, quantity: 1, reason: "Too small" });
  assert.equal(result.refundAmount, 85);
});

test("an error keeps only the status, a wrong answer is rejected and bad input sends nothing", async () => {
  globalThis.fetch = async () => new Response("SECRET detail", { status: 409 });
  await assert.rejects(requestReturn(11, { productId: 3, quantity: 1 }, "t"), error => error.status === 409 && !JSON.stringify(error).includes("SECRET"));
  globalThis.fetch = async () => Response.json({ ...answer, orderId: 99 });
  await assert.rejects(requestReturn(11, { productId: 3, quantity: 1 }, "t"), { kind: "invalid-response" });
  globalThis.fetch = async () => { throw new Error("must not be called"); };
  for (const bad of [[0, 3, 1], [11, 0, 1], [11, 3, 0], [11, 3, 1.5]])
    await assert.rejects(requestReturn(bad[0], { productId: bad[1], quantity: bad[2] }, "t"), { kind: "invalid-request" });
});

test("each failure has its own plain message", () => {
  assert.match(returnErrorMessage({ status: 409 }), /30-day/);
  assert.match(returnErrorMessage({ status: 404 }), /could not be found/);
  assert.match(returnErrorMessage({ status: 400 }), /quantity/);
  assert.match(returnErrorMessage({ status: 401 }), /log in again/);
  assert.match(returnErrorMessage({ kind: "invalid-response" }), /could not be requested/);
});

test("customer history follows the older cursor and retains rejected decisions", async () => {
  const rejected = { ...answer, status: "Rejected", reviewNote: "Incomplete package" };
  globalThis.fetch = async url => {
    assert.equal(url, "/api/customer/returns?beforeId=8");
    return Response.json({ items: [rejected], nextBeforeId: null });
  };
  assert.deepEqual((await fetchMyReturns(8)).items, [rejected]);
  await assert.rejects(fetchMyReturns(-1), { kind: "invalid-request" });
});

test("history rejects repeated cursors, unsafe notes and errors without displaying server text", async () => {
  for (const page of [
    { items: [answer], nextBeforeId: 8 },
    { items: [{ ...answer, reviewNote: {} }], nextBeforeId: null }
  ]) {
    globalThis.fetch = async () => Response.json(page);
    await assert.rejects(fetchMyReturns(8), { kind: "invalid-response" });
  }
  globalThis.fetch = async () => new Response("private", { status: 401 });
  await assert.rejects(fetchMyReturns(), error => error.status === 401 && !JSON.stringify(error).includes("private"));
});
