import test from "node:test";
import assert from "node:assert/strict";
import { ORDER_STEPS, orderStatusBadge, orderStatusLabel, paymentNote, showsProgress, stepStates } from "./order-status.js";

test("the steps are processing, in transit and delivered, in that order", () => {
  assert.deepEqual(ORDER_STEPS, ["Processing", "InTransit", "Delivered"]);
  assert.deepEqual(stepStates("Processing").map(step => step.label), ["Processing", "In transit", "Delivered"]);
});

test("orderStatusLabel shows readable text and keeps an unknown status visible", () => {
  assert.equal(orderStatusLabel("InTransit"), "In transit");
  assert.equal(orderStatusLabel("Delivered"), "Delivered");
  assert.equal(orderStatusLabel("Cancelled"), "Cancelled");
  assert.equal(orderStatusLabel("Strange"), "Strange");
});

test("stepStates marks finished, current and coming steps", () => {
  assert.deepEqual(stepStates("Processing").map(step => step.state), ["current", "todo", "todo"]);
  assert.deepEqual(stepStates("InTransit").map(step => step.state), ["done", "current", "todo"]);
  assert.deepEqual(stepStates("Delivered").map(step => step.state), ["done", "done", "current"]);
});

test("a cancelled order is not on the way to delivery", () => {
  assert.deepEqual(stepStates("Cancelled").map(step => step.state), ["todo", "todo", "todo"]);
});

test("each status has a badge tone and an icon, so color is never the only signal (SCRUM-178)", () => {
  assert.deepEqual(orderStatusBadge("Processing"), { label: "Processing", tone: "progress", icon: "…" });
  assert.deepEqual(orderStatusBadge("InTransit"), { label: "In transit", tone: "progress", icon: "➜" });
  assert.deepEqual(orderStatusBadge("Delivered"), { label: "Delivered", tone: "success", icon: "✓" });
  assert.deepEqual(orderStatusBadge("Cancelled"), { label: "Cancelled", tone: "danger", icon: "✕" });
  assert.deepEqual(orderStatusBadge("Returned"), { label: "Returned", tone: "neutral", icon: "↩" });
});

test("an unknown status stays visible in the neutral tone without an icon", () => {
  assert.deepEqual(orderStatusBadge("Strange"), { label: "Strange", tone: "neutral", icon: "" });
});

test("a refunded order says so and every other payment status stays silent (SCRUM-209)", () => {
  assert.equal(paymentNote("Refunded"), "Payment refunded");
  for (const status of ["Confirmed", "Pending", "Failed", "Unknown", undefined]) assert.equal(paymentNote(status), null);
});

test("only an order on its way shows the step line", () => {
  assert.deepEqual(["Processing", "InTransit", "Delivered"].map(showsProgress), [true, true, true]);
  assert.deepEqual(["Cancelled", "Returned", "Strange"].map(showsProgress), [false, false, false]);
});
