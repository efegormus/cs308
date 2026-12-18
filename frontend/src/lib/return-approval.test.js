import test from "node:test";
import assert from "node:assert/strict";
import { approvalFailure, approvalSummary, canConfirmApproval } from "./return-approval.js";

const row = { id: 7, orderId: 11, productId: 3, productName: "Phone", customerName: "Ayşe", quantity: 2, unitPrice: 85,
  listUnitPrice: 100, discountRate: 0.15, refundAmount: 170, status: "Requested" };

test("the summary names the customer, the product, the quantity and the exact paid refund", () => {
  const summary = approvalSummary(row);
  assert.equal(summary.title, "Approve return #7?");
  assert.equal(summary.customer, "Ayşe (order #11)");
  assert.equal(summary.product, "2 × Phone");
  assert.equal(summary.refund, "₺170,00");
  assert.equal(summary.refundBasis, "2 × ₺85,00 paid each after 15% off");
});

test("the refund basis leaves the discount out when none was given and never shows the list price", () => {
  const summary = approvalSummary({ ...row, discountRate: 0, unitPrice: 100, refundAmount: 200 });
  assert.equal(summary.refund, "₺200,00");
  assert.equal(summary.refundBasis, "2 × ₺100,00 paid each");
  assert.doesNotMatch(approvalSummary(row).refundBasis, /100/);
});

test("confirm needs the receipt box ticked and no request on its way", () => {
  assert.equal(canConfirmApproval({ received: false, pending: false }), false);
  assert.equal(canConfirmApproval({ received: true, pending: true }), false);
  assert.equal(canConfirmApproval({ received: "yes", pending: false }), false);
  assert.equal(canConfirmApproval({ received: true, pending: false }), true);
});

test("a conflict, a missing request or an ended session closes the dialog and reloads instead of resending", () => {
  for (const status of [401, 403, 404, 409]) {
    assert.deepEqual(approvalFailure(status), { close: true, reload: true, refreshCsrf: false }, String(status));
  }
});

test("a stale CSRF token or a server error keeps the dialog open and leaves the retry to the manager", () => {
  assert.deepEqual(approvalFailure(400), { close: false, reload: false, refreshCsrf: true });
  for (const status of [500, undefined]) {
    assert.deepEqual(approvalFailure(status), { close: false, reload: false, refreshCsrf: false }, String(status));
  }
});
