// The order status badge and the step line of the customer pages (SCRUM-178; DESIGN.md, Order status badges).
// Plain JavaScript React elements keep these components testable with the Node runner; styles/order-status.css
// is loaded by the pages that use them.
import { createElement as h } from "react";
import { orderStatusBadge, showsProgress, stepStates } from "../lib/order-status.js";

// A tinted pill with an icon and the status text. The icon is decoration; the text says the status.
export function OrderStatusBadge({ status } = {}) {
  const { label, tone, icon } = orderStatusBadge(status);
  return h("span", { className: `order-status-badge order-status-badge--${tone}` },
    icon && h("span", { className: "order-status-icon", "aria-hidden": true }, icon), label);
}

// Processing, in transit and delivered as a connected line. Nothing for a cancelled or returned order.
export function OrderStepper({ status, label = "Order progress" } = {}) {
  if (!showsProgress(status)) return null;
  return h("ol", { className: "order-stepper", "aria-label": label },
    stepStates(status).map(({ step, label: text, state }) =>
      h("li", { key: step, className: `order-stepper-step order-stepper-step--${state}`,
        "aria-current": state === "current" ? "step" : undefined }, text)));
}
