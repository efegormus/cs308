// The three steps of buying: cart, checkout and confirmation (SCRUM-182; DESIGN.md, Cart and checkout). Plain
// JavaScript React elements keep it testable with the Node runner; styles/checkout-steps.css is loaded by the pages.
import { createElement as h } from "react";

export const CHECKOUT_STEPS = ["Cart", "Checkout", "Confirmation"];

// current is "cart", "checkout" or "confirmation". Earlier steps are done, the current one is announced as the step.
export function CheckoutSteps({ current } = {}) {
  const index = CHECKOUT_STEPS.findIndex(step => step.toLowerCase() === current);
  return h("ol", { className: "checkout-steps", "aria-label": "Checkout progress" },
    CHECKOUT_STEPS.map((step, i) => {
      const state = i < index ? "done" : i === index ? "current" : "todo";
      return h("li", { key: step, className: `checkout-step checkout-step--${state}`,
        "aria-current": state === "current" ? "step" : undefined },
      h("span", { className: "checkout-step-dot", "aria-hidden": true }, state === "done" ? "✓" : String(i + 1)), step);
    }));
}
