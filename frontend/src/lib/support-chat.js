// Pure helpers for the support agent workspace (SCRUM-229, SCRUM-237). The server contract is docs/support-chat.md.
// No fetching and no React here, so the Node test runner covers all of it. Nothing from the server is trusted
// beyond its documented shape, and message text is only ever rendered as text, never as HTML.

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MiB per file, one file per message.

// MIME type and extension must agree, as in the backend (FileChatAttachmentStorage). The server still checks the bytes.
const ATTACHMENT_TYPES = new Map([
  ["application/pdf", [".pdf"]],
  ["image/png", [".png"]],
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/gif", [".gif"]],
  ["image/webp", [".webp"]],
  ["video/mp4", [".mp4"]],
  ["video/webm", [".webm"]]
]);
export const ATTACHMENT_ACCEPT = [...ATTACHMENT_TYPES.values()].flat().join(",");

/** A short sentence when the file cannot be sent, or null when it can. Mirrors the server's limits to save a round trip. */
export function validateAttachment(file) {
  if (!file || typeof file.name !== "string") return "Choose a file to send.";
  if (!(file.size > 0)) return "This file is empty.";
  if (file.size > MAX_ATTACHMENT_BYTES) return "Files must be 10 MiB or smaller.";
  const extensions = ATTACHMENT_TYPES.get(String(file.type).toLowerCase());
  const name = file.name.toLowerCase();
  if (!extensions || !extensions.some(extension => name.endsWith(extension)))
    return "Send a PDF, PNG, JPEG, GIF, WebP, MP4 or WebM file.";
  return null;
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The download URL is built from ids only; storage keys and paths never reach the browser (SCRUM-238). */
export function attachmentUrl(conversationId, attachmentId, { inline = false } = {}) {
  if (!Number.isSafeInteger(conversationId) || !Number.isSafeInteger(attachmentId)) return null;
  return `/api/chat/conversations/${conversationId}/attachments/${attachmentId}${inline ? "?inline=true" : ""}`;
}

export const attachmentKind = contentType =>
  /^image\/(png|jpeg|gif|webp)$/.test(contentType) ? "image" : /^video\/(mp4|webm)$/.test(contentType) ? "video" : "file";

const isId = value => Number.isSafeInteger(value) && value > 0;

function parseAttachment(raw) {
  if (!isId(raw?.id) || typeof raw.fileName !== "string" || typeof raw.contentType !== "string") return null;
  return { id: raw.id, fileName: raw.fileName, contentType: raw.contentType, size: Number.isFinite(raw.size) ? raw.size : 0 };
}

/** A message in the documented shape, or null. Text-only messages carry attachments: []. */
export function parseMessage(raw) {
  if (!isId(raw?.id) || typeof raw.sender !== "string" || typeof raw.sentAt !== "string") return null;
  const attachments = Array.isArray(raw.attachments) ? raw.attachments.map(parseAttachment).filter(Boolean) : [];
  return { id: raw.id, sender: raw.sender, body: typeof raw.body === "string" ? raw.body : "", sentAt: raw.sentAt, attachments };
}

const optionalText = value => (typeof value === "string" && value !== "" ? value : null);

/**
 * A conversation row, or null. The queue and the events send ChatView (id, status, agentId, createdAt, closedAt); the
 * agent's own list (Assigned, SCRUM-231) also has claimedAt, isGuest, customerName and lastMessageAt.
 */
export function parseChat(raw) {
  if (!isId(raw?.id) || typeof raw.status !== "string") return null;
  return {
    id: raw.id, status: raw.status, agentId: Number.isSafeInteger(raw.agentId) ? raw.agentId : null,
    createdAt: optionalText(raw.createdAt), closedAt: optionalText(raw.closedAt), claimedAt: optionalText(raw.claimedAt),
    isGuest: raw.isGuest === true, customerName: optionalText(raw.customerName), lastMessageAt: optionalText(raw.lastMessageAt)
  };
}

export const parseChats = raw => (Array.isArray(raw) ? raw : raw?.chats ?? []).map(parseChat).filter(Boolean);

/** The next cursor of an Assigned page, or null on the last page. */
export const nextCursor = raw => (Number.isSafeInteger(raw?.nextAfterId) ? raw.nextAfterId : null);

/** "Ada Yılmaz", "Guest" or "Customer": the label of the person on the other side of a conversation. */
export const chatWho = chat => (chat?.isGuest ? "Guest" : chat?.customerName ?? "Customer");

/**
 * Adds incoming messages to the current ones. The server id is the key, so a live event that arrives again in a history
 * page (after a reconnect) is kept once. The result is ordered by id, which is the order the server stored them in.
 */
export function mergeMessages(current, incoming) {
  const byId = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) if (message) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

// The hub writes times in UTC with up to seven decimals and drops trailing zeros ("...:05.12Z"), so two texts are compared
// after padding. Date would round to milliseconds.
const comparableTime = value => {
  const [whole, fraction = ""] = String(value ?? "").replace(/Z$/, "").split(".");
  return whole && `${whole}.${fraction.padEnd(7, "0")}`;
};

/** Remembers the newest message time this page knows of for a chat (seen: Map of id to time). */
export function noteMessageTime(seen, id, sentAt) {
  const time = comparableTime(sentAt);
  if (!seen.has(id) || time > seen.get(id)) seen.set(id, time);
}

/**
 * Ids of chats that got a message this page has not received, such as while the connection was down: the list's
 * lastMessageAt is newer than the newest time in seen. A chat seen for the first time only sets its starting point, and
 * the open chat is skipped because its History is loaded again. Updates seen.
 */
export function missedChats(seen, chats, openId) {
  return chats.filter(chat => {
    const before = seen.get(chat.id);
    noteMessageTime(seen, chat.id, chat.lastMessageAt);
    return before !== undefined && chat.id !== openId && seen.get(chat.id) > before;
  }).map(chat => chat.id);
}

/**
 * The customer context for the side panel (SCRUM-237), as CustomerContext sends it (SCRUM-231): customerId, name, email,
 * cart, orders (with deliveryStatus) and wishlist. Only these parts are kept. A guest has customerId null and no data.
 */
export function parseContext(raw) {
  if (!raw || typeof raw !== "object") return null;
  const customerId = Number.isSafeInteger(raw.customerId) ? raw.customerId : null;
  if (customerId === null) return { guest: true, profile: null, cart: [], orders: [], wishlist: [] };
  const list = value => (Array.isArray(value) ? value : []);
  const text = value => (typeof value === "string" && value !== "" ? value : null);
  return {
    guest: false,
    profile: text(raw.name) || text(raw.email) ? { name: text(raw.name), email: text(raw.email) } : null,
    cart: list(raw.cart).filter(item => isId(item?.productId)).map(item => ({
      productId: item.productId, name: text(item.name) ?? `Product ${item.productId}`, quantity: Number(item.quantity) || 0 })),
    orders: list(raw.orders).filter(order => isId(order?.id)).map(order => ({
      id: order.id, status: text(order.status) ?? "Unknown", total: Number.isFinite(order.grandTotal) ? order.grandTotal : null,
      deliveryStatus: text(order.deliveryStatus) })),
    wishlist: list(raw.wishlist).filter(item => isId(item?.productId)).map(item => ({
      productId: item.productId, name: text(item.name) ?? `Product ${item.productId}` }))
  };
}

/**
 * A hub failure as { status, message, unsupported }. The server throws HubException("409: text"), and the client sees
 * that text. A hub method the server does not have (an older backend) is reported as unsupported instead of as an error.
 */
export function parseHubError(error) {
  const text = String(error?.message ?? "");
  if (/method does not exist/i.test(text)) return { status: 501, message: "This is not available yet.", unsupported: true };
  const match = /(?:HubException:\s*)?\b([45]\d\d): (.*)$/s.exec(text);
  if (match) return { status: Number(match[1]), message: match[2].trim(), unsupported: false };
  return { status: null, message: "The connection to support chat failed.", unsupported: false };
}

/** The sentence an agent sees for a failed action, by status. Nothing from the server text is trusted for wording. */
export function hubErrorNote(error, action) {
  const { status, unsupported } = parseHubError(error);
  if (unsupported) return `${action} is not available on this server.`;
  if (status === 401 || status === 403) return "Your session ended or your account has no access. Log in again.";
  if (status === 404) return "This conversation is no longer available to you.";
  if (status === 409) return action === "Claiming" ? "Another agent already claimed this conversation." : "This conversation is closed.";
  if (status === 400) return "That message is not valid. Use 1 to 2000 characters.";
  return `${action} failed. Check your connection and try again.`;
}

/** True when the failure means the login is gone, so the page should stop and ask for a new login. */
export const isSessionLoss = error => [401, 403].includes(parseHubError(error).status);

export function senderLabel(sender) {
  return sender === "Agent" ? "You" : sender === "Guest" ? "Guest" : "Customer";
}

export function messageDraftNote(text) {
  const length = String(text ?? "").trim().length;
  if (length > MAX_MESSAGE_LENGTH) return `${length - MAX_MESSAGE_LENGTH} characters over the ${MAX_MESSAGE_LENGTH} limit.`;
  return null;
}

/** Whether Send should be enabled: text within the limit, or a chosen file (an attachment-only message is allowed). */
export function canSend({ text, file, open, busy }) {
  if (!open || busy) return false;
  const length = String(text ?? "").trim().length;
  return length > MAX_MESSAGE_LENGTH ? false : length > 0 || Boolean(file);
}

export const isClosed = chat => chat?.status === "Closed";
