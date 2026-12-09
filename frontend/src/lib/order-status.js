// The fulfillment steps of an order as the course project names them: processing, in-transit and delivered.
export const ORDER_STEPS = ["Processing", "InTransit", "Delivered"];

// "Returned" is not an order status of the API yet (returns are SCRUM-89); the badge already knows it.
const LABELS = { Processing: "Processing", InTransit: "In transit", Delivered: "Delivered", Cancelled: "Cancelled", Returned: "Returned" };

// The badge look of each status (SCRUM-178): a tone for the color and an icon, so color is never the only signal.
const BADGES = {
  Processing: { tone: "progress", icon: "…" },
  InTransit: { tone: "progress", icon: "➜" },
  Delivered: { tone: "success", icon: "✓" },
  Cancelled: { tone: "danger", icon: "✕" },
  Returned: { tone: "neutral", icon: "↩" }
};

// How the badge of a status looks. An unknown status is shown in the neutral tone without an icon.
export function orderStatusBadge(status) {
  return { label: orderStatusLabel(status), ...(BADGES[status] ?? { tone: "neutral", icon: "" }) };
}

// Only an order that is on its way to the customer shows the step line; a cancelled or returned one does not.
export function showsProgress(status) {
  return ORDER_STEPS.includes(status);
}

// The payment line of an order card (SCRUM-209): a cancelled order says its payment was paid back; other orders say nothing,
// because "paid" is the normal case. An unknown payment status is not shown either.
export function paymentNote(paymentStatus) {
  return paymentStatus === "Refunded" ? "Payment refunded" : null;
}

// The text shown for an order status. An unknown status is shown as is rather than hidden.
export function orderStatusLabel(status) {
  return LABELS[status] ?? String(status);
}

// Where the order is on the way to the customer: "done", "current" or "todo" for each step.
// A cancelled order is not on that way, so none of its steps is marked.
export function stepStates(status) {
  const index = ORDER_STEPS.indexOf(status);
  return ORDER_STEPS.map((step, position) => ({
    step,
    label: LABELS[step],
    state: index === -1 ? "todo" : position < index ? "done" : position === index ? "current" : "todo"
  }));
}
