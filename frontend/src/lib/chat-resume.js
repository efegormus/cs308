// Remembering which conversation this tab was in, so a reload or a new page load can go back to it (SCRUM-236). Only the
// conversation number is kept, in sessionStorage (this tab only, gone when the tab closes), next to the identity it belongs to.
// Messages and guest credentials are never stored; the server checks ownership again on every Join, History and download.
const KEY = "siesta.support-chat";

/** The identity a stored conversation belongs to: the signed-in account's id, or the guest of this browser. */
export function chatIdentity(account) {
  return account?.id != null ? `account:${account.id}` : "guest";
}

/** The browser's sessionStorage, or null when it is blocked (private modes, strict settings). */
export function browserStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function saveResume(storage, identity, conversationId) {
  try {
    storage?.setItem(KEY, JSON.stringify({ identity, conversationId }));
  } catch {
    // A full or blocked storage only means the chat starts fresh after a reload.
  }
}

export function clearResume(storage) {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** The conversation number stored for this identity, or null. A number stored for another identity is removed, never returned. */
export function loadResume(storage, identity) {
  let stored = null;
  try {
    stored = JSON.parse(storage?.getItem(KEY) ?? "null");
  } catch {
    clearResume(storage);
    return null;
  }
  if (stored == null) return null;
  if (stored.identity !== identity || !Number.isInteger(stored.conversationId) || stored.conversationId < 1) {
    clearResume(storage);
    return null;
  }
  return stored.conversationId;
}
