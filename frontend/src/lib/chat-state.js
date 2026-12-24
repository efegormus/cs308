// The customer support chat, as plain data (SCRUM-228, requirement 13). The contract is docs/support-chat.md: the server owns
// message IDs, timestamps and sender kinds, so this file only validates, merges and describes them. No React in here.

export const MAX_MESSAGE_LENGTH = 2000;

// What the conversation itself is (the server's Waiting/Active/Closed), then "none" before it starts.
// "open" is a conversation that was taken up again after a reload: the server says it is not closed, but not whether an
// agent has joined yet (Join and History carry no status), so the screen does not claim either.
export const CHAT_STATUS = Object.freeze({ none: "none", waiting: "waiting", active: "active", closed: "closed", open: "open" });
// How the live connection is doing.
export const CONNECTION = Object.freeze({ idle: "idle", connecting: "connecting", connected: "connected", reconnecting: "reconnecting", failed: "failed" });

/** The launcher is for guests and customers; staff accounts cannot create customer chats (the server refuses them too). */
export function chatAvailableFor(account) {
  return account == null || account.role === "Customer";
}

/** The status from a ChatView ("Waiting", "Active", "Closed"), or null when the value is not one of them. */
export function parseStatus(value) {
  const status = typeof value === "string" ? value.toLowerCase() : "";
  return CHAT_STATUS[status] && status !== "none" && status !== "open" ? status : null;
}

/** A conversation the server returned: { id, status, agentId, createdAt }, or null when the shape is wrong. */
export function parseConversation(raw) {
  const status = parseStatus(raw?.status);
  if (!Number.isInteger(raw?.id) || raw.id < 1 || !status) return null;
  return { id: raw.id, status };
}

/** A message the server returned, reduced to what the screen shows, or null when it is not a message. */
export function parseMessage(raw) {
  if (!Number.isInteger(raw?.id) || raw.id < 1) return null;
  if (typeof raw.sender !== "string" || typeof raw.body !== "string" || typeof raw.sentAt !== "string") return null;
  const attachments = Array.isArray(raw.attachments) ? raw.attachments.filter(a => Number.isInteger(a?.id) && typeof a.fileName === "string") : [];
  return { id: raw.id, sender: raw.sender, body: raw.body, sentAt: raw.sentAt, attachments };
}

/**
 * Adds messages to the list by their server ID: a message that is already there is not shown twice (the sender gets the
 * reply of Send and the live event for the same message), and the list stays in ID order, which is the order they were saved.
 */
export function mergeMessages(current, incoming) {
  const byId = new Map(current.map(message => [message.id, message]));
  for (const raw of incoming) {
    const message = parseMessage(raw);
    if (message) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** True for the messages the customer wrote (Guest or Customer), false for the support agent's. */
export function isOwnMessage(message) {
  return message.sender !== "Agent";
}

/** The word shown above a message: who wrote it, as the customer sees it. */
export function senderLabel(message) {
  return isOwnMessage(message) ? "You" : "Support";
}

/** The trimmed text to send, or null while the draft is empty or too long. */
export function draftToSend(draft) {
  const text = typeof draft === "string" ? draft.trim() : "";
  return text.length >= 1 && text.length <= MAX_MESSAGE_LENGTH ? text : null;
}

/**
 * Whether the Send button works: a conversation that is not closed, a live connection, one message at a time, and either a
 * valid draft or a chosen file (a file can go without text; text that is too long cannot go at all).
 */
export function canSend({ status, connection, draft, sending, hasFile = false }) {
  const text = typeof draft === "string" ? draft.trim() : "";
  const textOk = hasFile ? text.length <= MAX_MESSAGE_LENGTH : draftToSend(draft) !== null;
  return !sending && connection === CONNECTION.connected
    && (status === CHAT_STATUS.waiting || status === CHAT_STATUS.active || status === CHAT_STATUS.open) && textOk;
}

/**
 * What the screen changes to when the server says a conversation was closed: the closed state, for this conversation only.
 * Null when the event is for another conversation or does not say "closed".
 */
export function closedUpdate(currentId, conversation) {
  return currentId != null && conversation?.id === currentId && conversation.status === CHAT_STATUS.closed
    ? { status: CHAT_STATUS.closed, error: null }
    : null;
}

/** True when the server says the conversation is over for this customer: closed (409) or no longer theirs (404). */
export function conversationEnded(error) {
  const status = typeof error === "number" ? error : error?.status ?? hubErrorStatus(error);
  return status === 404 || status === 409;
}

/** One line that says where the chat stands; an empty string while nothing needs saying. */
export function statusLine({ status, connection }) {
  if (connection === CONNECTION.failed) return "Could not connect to support.";
  if (connection === CONNECTION.reconnecting) return "Connection lost. Trying to reconnect…";
  if (connection === CONNECTION.connecting) return "Connecting…";
  if (status === CHAT_STATUS.waiting) return "Waiting for a support agent to join.";
  if (status === CHAT_STATUS.active) return "A support agent is with you.";
  if (status === CHAT_STATUS.open) return "Conversation restored.";
  if (status === CHAT_STATUS.closed) return "This conversation is closed.";
  return "";
}

/** The status number of a hub error: the server writes "409: Conversation is closed." as the message. */
export function hubErrorStatus(error) {
  const found = /(?:^|:\s)(\d{3}): /.exec(String(error?.message ?? ""));
  return found ? Number(found[1]) : null;
}

/** What the customer reads when a request fails; written here, the server's text is never shown. */
export function chatErrorMessage(error) {
  const status = typeof error === "number" ? error : error?.status ?? hubErrorStatus(error);
  if (status === 409) return "This conversation is closed. Start a new one to keep chatting.";
  if (status === 429) return "Too many chats were started. Wait a minute and try again.";
  if (status === 403) return "Support chat is not available for this account.";
  if (status === 400) return `Write between 1 and ${MAX_MESSAGE_LENGTH} characters.`;
  if (status === 404) return "This conversation is no longer available.";
  return "Something went wrong. Try again.";
}

/** The time of a message as "14:05". The server writes UTC without a zone mark, so one is added before the browser reads it. */
export function messageTime(sentAt, locale) {
  if (typeof sentAt !== "string") return "";
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/.test(sentAt) ? sentAt : `${sentAt}Z`);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}
