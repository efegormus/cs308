// The receipt confirmation in front of a return approval (SCRUM-239). Approving refunds the paid price and puts the
// units back in stock in one step, so the sales manager first sees who gets how much for what and ticks that the
// product is physically back. Pure, so Node can test it; SalesReturns.jsx draws the dialog.
import { formatMoney, formatRate } from "./admin-format.js";

/** The lines of the dialog: the customer, the product and quantity, and the refund with how it was worked out. */
export function approvalSummary(row) {
  const discount = row.discountRate ? ` after ${formatRate(row.discountRate)} off` : "";
  return {
    title: `Approve return #${row.id}?`,
    customer: `${row.customerName} (order #${row.orderId})`,
    product: `${row.quantity} × ${row.productName}`,
    refund: formatMoney(row.refundAmount),
    refundBasis: `${row.quantity} × ${formatMoney(row.unitPrice)} paid each${discount}`
  };
}

/** Confirm works only once the receipt box is ticked and no decision is on its way. */
export const canConfirmApproval = ({ received, pending }) => received === true && !pending;

/**
 * What the dialog does after a failed approval. Nothing is ever sent again on its own: the manager decides.
 *   409 (decided meanwhile), 404 (gone), 401/403 (session over or wrong role): close and reload the list.
 *   400 (CSRF token refreshed) and anything else: stay open so the manager can try once more by hand.
 */
export function approvalFailure(status) {
  const settled = [401, 403, 404, 409].includes(status);
  return { close: settled, reload: settled, refreshCsrf: status === 400 };
}
