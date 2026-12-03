// The order summary beside the cart lines (SCRUM-182): item count, what the shopper saves, the total and the
// checkout action. The action is passed in because it depends on the login state.
import { createElement as h } from "react";
import { cartListTotal, cartSavings } from "../lib/cart-summary.js";
import { formatPrice } from "../lib/product-display.js";

export function CartSummary({ cart, action, note } = {}) {
  const savings = cartSavings(cart.items);
  const count = `${cart.itemCount} ${cart.itemCount === 1 ? "item" : "items"}`;
  return h("aside", { className: "cart-summary", "aria-labelledby": "cart-summary-heading" },
    h("h2", { id: "cart-summary-heading" }, "Order summary"),
    savings > 0 && h("p", { className: "cart-summary-row" }, h("span", null, `Items (${cart.itemCount})`), h("span", null, formatPrice(cartListTotal(cart.items)))),
    savings > 0 && h("p", { className: "cart-summary-row cart-summary-save" }, h("span", null, "You save"), h("span", null, `−${formatPrice(savings)}`)),
    h("p", { className: "cart-total" }, h("span", null, `Total (${count})`), h("strong", null, formatPrice(cart.total))),
    note && h("p", { className: "cart-summary-note", role: "status" }, note),
    action);
}
