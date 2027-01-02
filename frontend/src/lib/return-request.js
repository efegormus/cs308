// The customer's "Request a return" action (SCRUM-89; API: POST /api/customer/orders/{id}/returns, docs/returns.md).
// The server checks the 30-day window and the quantities again; this only decides what the form offers.
const id = value => Number.isSafeInteger(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const money = value => Number.isFinite(value) && value >= 0;
const instant = value => typeof value === "string" && Number.isFinite(Date.parse(value));
const nullableInstant = value => value === null || instant(value);

export const MAX_REASON_LENGTH = 500;
export const RETURN_STATUSES = Object.freeze(["Requested", "Received", "Approved", "Rejected"]);

/** One delivered line of the order history with its return counters. */
export const isReturnItem = value => id(value?.productId) && typeof value.name === "string" && money(value.unitPrice)
  && count(value.returnable) && count(value.pending) && count(value.refunded);

/** The products the customer can still ask to return; empty when the 30-day window is closed. */
export function returnableItems(order) {
  if (order?.status !== "Delivered" || order.canReturn !== true || !Array.isArray(order.returnItems)) return [];
  return order.returnItems.filter(item => isReturnItem(item) && item.returnable > 0);
}

export const canRequestReturn = order => returnableItems(order).length > 0;

/**
 * A short note per product about returns that are already pending or refunded, for the order card (SCRUM-219):
 * "Return requested: Phone (waiting for approval)", with "× 2" after the name when more than one unit waits, and
 * "Refunded: Phone" for units already paid back. Each note has its own key (productId and kind).
 */
export function returnNotes(order) {
  if (!Array.isArray(order?.returnItems)) return [];
  const units = (name, count) => count > 1 ? `${name} × ${count}` : name;
  const notes = [];
  for (const item of order.returnItems.filter(isReturnItem)) {
    if (item.pending > 0) notes.push({ key: `${item.productId}-pending`, productId: item.productId,
      text: `Return requested: ${units(item.name, item.pending)} (waiting for approval)` });
    if (item.refunded > 0) notes.push({ key: `${item.productId}-refunded`, productId: item.productId,
      text: `Refunded: ${units(item.name, item.refunded)}` });
  }
  return notes;
}

/** The form's problems, keyed by field; empty when it can be sent. */
export function validateReturn({ productId, quantity, reason = "" }, items) {
  const errors = {};
  const item = items.find(value => value.productId === productId);
  if (!item) errors.productId = "Choose a product to return.";
  if (!Number.isSafeInteger(quantity) || quantity < 1) errors.quantity = "Choose at least one item.";
  else if (item && quantity > item.returnable) errors.quantity = `You can return at most ${item.returnable}.`;
  if (typeof reason !== "string" || reason.length > MAX_REASON_LENGTH) errors.reason = `Keep the reason under ${MAX_REASON_LENGTH} characters.`;
  return errors;
}

/** The server's answer: the new request, for the order and product that were asked for. */
export const isReturnRequest = (value, orderId, productId) => id(value?.id) && value.orderId === orderId
  && value.productId === productId && typeof value.productName === "string" && id(value.quantity)
  && money(value.unitPrice) && money(value.refundAmount) && RETURN_STATUSES.includes(value.status)
  && instant(value.requestedAt) && nullableInstant(value.reviewedAt) && nullableInstant(value.refundedAt);

/** One request of the queue: the shape of the customer's answer plus the customer's name and the list price. */
export const isQueuedReturn = value => isReturnRequest(value, value?.orderId, value?.productId) && id(value.orderId)
  && id(value.productId) && typeof value.customerName === "string" && money(value.listUnitPrice)
  && typeof value.reason === "string" && (value.reviewNote === null || typeof value.reviewNote === "string");

/** A page of the queue, newest first; the cursor must move backward so "Load more" can never loop. */
export const isReturnPage = (value, beforeId = 0) => Array.isArray(value?.items) && value.items.length <= 50
  && value.items.every(item => isQueuedReturn(item) && (beforeId === 0 || item.id < beforeId))
  && (value.nextBeforeId === null || (id(value.nextBeforeId) && (beforeId === 0 || value.nextBeforeId < beforeId)));

export async function fetchMyReturns(beforeId = 0, { signal } = {}) {
  if (!count(beforeId)) throw { kind: "invalid-request" };
  signal?.throwIfAborted();
  const response = await fetch(`/api/customer/returns?beforeId=${beforeId}`, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw { status: response.status, headers: response.headers };
  let data;
  try { data = await response.json(); } catch { throw { kind: "invalid-response" }; }
  if (!isReturnPage(data, beforeId)) throw { kind: "invalid-response" };
  return data;
}

export async function requestReturn(orderId, { productId, quantity, reason = "" }, token, { signal } = {}) {
  if (!id(orderId) || !id(productId) || !id(quantity) || typeof reason !== "string") throw { kind: "invalid-request" };
  signal?.throwIfAborted();
  const response = await fetch(`/api/customer/orders/${orderId}/returns`, {
    method: "POST", signal,
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-CSRF-TOKEN": token },
    body: JSON.stringify({ productId, quantity, reason: reason.trim() })
  });
  if (!response.ok) throw { status: response.status };
  let value;
  try { value = await response.json(); } catch { throw { kind: "invalid-response" }; }
  if (!isReturnRequest(value, orderId, productId)) throw { kind: "invalid-response" };
  return value;
}

/** What the customer reads when a request fails. Nothing from the server's error body is shown. */
export function returnErrorMessage(error) {
  if (error?.status === 409) return "This product can no longer be returned (the 30-day period ended or it is already in a return). The list was refreshed.";
  if (error?.status === 404) return "This order or product could not be found.";
  if (error?.status === 400) return "Please check the quantity and try again.";
  if ([401, 403].includes(error?.status)) return "Please log in again to request a return.";
  return "The return could not be requested. Please try again.";
}
