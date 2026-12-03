import assert from "node:assert/strict";
import test from "node:test";
import { statusCounts, SUMMARY_STATUSES } from "./order-status-counts.js";

test("the summary shows the four statuses in the order of an order's life, then cancelled", () => {
  assert.deepEqual([...SUMMARY_STATUSES], ["Processing", "InTransit", "Delivered", "Cancelled"]);
});

test("every status is counted and a status without orders is 0", () => {
  const orders = ["Processing", "Delivered", "Delivered", "Cancelled", "Processing", "Delivered"].map((status, i) => ({ orderId: i + 1, status }));
  assert.deepEqual(statusCounts(orders), { Processing: 2, InTransit: 0, Delivered: 3, Cancelled: 1 });
  assert.deepEqual(statusCounts([]), { Processing: 0, InTransit: 0, Delivered: 0, Cancelled: 0 });
});

test("a status the summary does not know is not counted and the input is not changed", () => {
  const orders = Object.freeze([Object.freeze({ orderId: 1, status: "Returned" }), Object.freeze({ orderId: 2, status: "InTransit" })]);
  assert.deepEqual(statusCounts(orders), { Processing: 0, InTransit: 1, Delivered: 0, Cancelled: 0 });
  assert.deepEqual(statusCounts([{ status: "toString" }]), { Processing: 0, InTransit: 0, Delivered: 0, Cancelled: 0 });
});
