// Client for the sales manager's return queue and decisions (SCRUM-90; contract: docs/returns.md).
// Responses are checked before they are shown; nothing from an error body is forwarded. Writes carry the CSRF token.
import { isQueuedReturn, isReturnPage, MAX_REASON_LENGTH, RETURN_STATUSES } from "./return-request.js";

const id = value => Number.isSafeInteger(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const money = value => Number.isFinite(value) && value >= 0;

export const RETURN_FILTERS = Object.freeze([
  { id: "Requested", label: "Waiting" },
  { id: "", label: "All" }
]);

export { isQueuedReturn, isReturnPage };

export const isReturnDecision = (value, returnId, status) => isQueuedReturn(value?.request) && value.request.id === returnId
  && value.request.status === status && typeof value.alreadyDecided === "boolean"
  && count(value.stockRestored) && money(value.refunded);

async function request(path, { method = "GET", body, token, signal } = {}, validate) {
  signal?.throwIfAborted();
  const writes = method !== "GET";
  const response = await fetch(path, {
    method, signal,
    headers: { Accept: "application/json", ...(writes ? { "X-CSRF-TOKEN": token, "Content-Type": "application/json" } : {}) },
    ...(writes ? { body: JSON.stringify(body ?? {}) } : {})
  });
  if (!response.ok) throw { status: response.status, headers: response.headers };
  let data;
  try { data = await response.json(); } catch { throw { kind: "invalid-response" }; }
  if (!validate(data)) throw { kind: "invalid-response" };
  return data;
}

export function fetchReturns({ status = "Requested", beforeId = 0, signal } = {}) {
  if (!Number.isSafeInteger(beforeId) || beforeId < 0 || (status !== "" && !RETURN_STATUSES.includes(status))) throw { status: 400 };
  const query = new URLSearchParams({ beforeId: String(beforeId) });
  if (status) query.set("status", status);
  return request(`/api/sales/returns?${query}`, { signal }, data => isReturnPage(data, beforeId));
}

/** Approves a return: the server puts the units back in stock and refunds the paid price. */
export function approveReturn(returnId, token, { signal } = {}) {
  if (!id(returnId)) throw { status: 400 };
  return request(`/api/sales/returns/${returnId}/approve`, { method: "POST", token, signal },
    data => isReturnDecision(data, returnId, "Approved"));
}

/** Rejects a return with an optional note for the customer. */
export function rejectReturn(returnId, note, token, { signal } = {}) {
  if (!id(returnId) || typeof note !== "string" || note.length > MAX_REASON_LENGTH) throw { status: 400 };
  return request(`/api/sales/returns/${returnId}/reject`, { method: "POST", body: { note: note.trim() || null }, token, signal },
    data => isReturnDecision(data, returnId, "Rejected"));
}

/** What the manager reads when a decision fails. */
export function decisionErrorMessage(error) {
  if (error?.status === 409) return "Another decision was already made for this return. The list was refreshed.";
  if (error?.status === 404) return "This return request no longer exists. The list was refreshed.";
  if (error?.status === 400) return "Your session needed a refresh. Please try again.";
  if ([401, 403].includes(error?.status)) return "Please log in again with a sales manager account.";
  return "The decision could not be saved. Please try again.";
}
