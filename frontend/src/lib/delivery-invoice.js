// The invoice of a delivery's order for the product manager (delivery department, SCRUM-232).
// API: GET /api/product-management/invoices/{orderId} (docs/invoices.md). The fetching is shared: invoice-file.js.
import { fetchInvoiceFile, invoiceFileError } from "./invoice-file.js";

const id = value => Number.isSafeInteger(value) && value > 0;

/** The product manager's PDF address for one order. Only this address is used. */
export function deliveryInvoiceUrl(orderId, { inline = false } = {}) {
  if (!id(orderId)) throw { kind: "invalid-request" };
  return `/api/product-management/invoices/${orderId}${inline ? "?inline=true" : ""}`;
}

/** Fetches the PDF: { blob, fileName }, or throws { status } or { kind } (invoice-file.js). */
export async function fetchDeliveryInvoice(orderId, { inline = false, signal } = {}) {
  return fetchInvoiceFile(deliveryInvoiceUrl(orderId, { inline }), orderId, { signal });
}

/** What the manager reads when an invoice cannot be shown. The delivery itself is never changed. */
export function deliveryInvoiceError(error, orderId) {
  return invoiceFileError(error, {
    missing: `The invoice for order #${orderId} is not ready yet. Refresh the deliveries and try again in a moment.`,
    forbidden: "Only product managers can open delivery invoices.",
    blocked: `Your browser blocked the new tab for order #${orderId}. Allow pop-ups for this site or use Download invoice.`,
    unreadable: `The invoice for order #${orderId} could not be read. Please try again.`
  });
}
