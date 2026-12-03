// The order status summary of the customer dashboard (SCRUM-179): one tile per status with its count, each a link to
// the order list. Plain JavaScript React elements keep it testable with the Node runner.
import { createElement as h } from "react";
import { Link } from "react-router";
import { statusCounts, SUMMARY_STATUSES } from "../lib/order-status-counts.js";
import { OrderStatusBadge } from "./OrderStatus.js";

// `hasMore` is true when the loaded orders are only the newest page, so the counts say how many orders they cover.
export function OrderStatusSummary({ orders, hasMore = false } = {}) {
  const counts = statusCounts(orders);
  return h("section", { className: "status-summary", "aria-label": "Orders by status" },
    h("ul", { className: "status-summary-list" }, SUMMARY_STATUSES.map(status =>
      h("li", { key: status },
        h(Link, { className: "status-tile", to: "/orders" },
          h(OrderStatusBadge, { status }),
          h("span", { className: "status-tile-count" }, counts[status]),
          h("span", { className: "status-tile-unit" }, counts[status] === 1 ? "order" : "orders"))))),
    hasMore && h("p", { className: "status-summary-note" }, `Counted from your latest ${orders.length} orders.`));
}
