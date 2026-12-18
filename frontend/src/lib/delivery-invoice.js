// The invoice of a delivery's order for the product manager (delivery department, SCRUM-232).
// API: GET /api/product-management/invoices/{orderId} (docs/invoices.md). Pure apart from fetch, so Node can test it.
//
// The PDF is fetched first instead of linking to it, so a missing invoice or an ended session is explained on the
// Deliveries screen instead of leaving the manager on a raw error page in a new tab.
import { normalizeRequestError } from "./request-errors.js";

const id = value => Number.isSafeInteger(value) && value > 0;
const SAFE_FILE_NAME = /^INV-[A-Z0-9-]+\.pdf$/;

/** The product manager's PDF address for one order. Only this address is used. */
export function deliveryInvoiceUrl(orderId, { inline = false } = {}) {
  if (!id(orderId)) throw { kind: "invalid-request" };
  return `/api/product-management/invoices/${orderId}${inline ? "?inline=true" : ""}`;
}

/**
 * The file name from Content-Disposition when it is an invoice number (INV-2026-000801.pdf), otherwise a name built
 * from the order, so a header can never choose a path or an odd extension.
 */
export function invoiceFileName(disposition, orderId) {
  const text = typeof disposition === "string" ? disposition : "";
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(text);
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(text);
  let name = null;
  try { name = encoded ? decodeURIComponent(encoded[1].trim()) : plain?.[1].trim() ?? null; } catch { name = null; }
  return name && SAFE_FILE_NAME.test(name) ? name : `invoice-order-${orderId}.pdf`;
}

/**
 * Fetches the PDF: { blob, fileName }. Throws { status } for an HTTP error and { kind: "invalid-response" } when the
 * answer is not a PDF (for example the app's HTML page instead of the API).
 */
export async function fetchDeliveryInvoice(orderId, { inline = false, signal } = {}) {
  const url = deliveryInvoiceUrl(orderId, { inline });
  signal?.throwIfAborted();
  const response = await fetch(url, { signal, credentials: "same-origin", headers: { Accept: "application/pdf" } });
  if (!response.ok) throw { status: response.status, headers: response.headers };
  const type = response.headers.get("Content-Type") ?? "";
  if (!/^application\/pdf\b/i.test(type)) throw { kind: "invalid-response" };
  const blob = await response.blob();
  if (blob.size === 0) throw { kind: "invalid-response" };
  return { blob, fileName: invoiceFileName(response.headers.get("Content-Disposition"), orderId) };
}

/** What the manager reads when an invoice cannot be shown. The delivery itself is never changed. */
export function deliveryInvoiceError(error, orderId) {
  const status = error?.status;
  if (status === 404) return `The invoice for order #${orderId} is not ready yet. Refresh the deliveries and try again in a moment.`;
  if (status === 401) return "Your session ended. Log in again to open the invoice.";
  if (status === 403) return "Only product managers can open delivery invoices.";
  if (error?.kind === "popup-blocked") return `Your browser blocked the new tab for order #${orderId}. Allow pop-ups for this site or use Download invoice.`;
  if (error?.kind === "invalid-response") return `The invoice for order #${orderId} could not be read. Please try again.`;
  return normalizeRequestError(error).message;
}
