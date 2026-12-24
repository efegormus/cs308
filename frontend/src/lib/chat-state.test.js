import assert from "node:assert/strict";
import test from "node:test";
import {
  CHAT_STATUS, CONNECTION, MAX_MESSAGE_LENGTH, canSend, chatAvailableFor, chatErrorMessage, closedUpdate, conversationEnded, draftToSend, hubErrorStatus,
  isOwnMessage, mergeMessages, messageTime, parseConversation, parseMessage, senderLabel, statusLine
} from "./chat-state.js";

const message = (id, extra = {}) => ({ id, sender: "Guest", body: `m${id}`, sentAt: "2026-12-16T12:00:00Z", attachments: [], ...extra });

test("guests and customers get the chat, staff do not", () => {
  assert.equal(chatAvailableFor(null), true);
  assert.equal(chatAvailableFor({ role: "Customer" }), true);
  for (const role of ["SupportAgent", "ProductManager", "SalesManager", "Admin"]) assert.equal(chatAvailableFor({ role }), false);
});

test("a conversation needs a whole-number id and a known status", () => {
  assert.deepEqual(parseConversation({ id: 4, status: "Waiting", agentId: null, createdAt: "x" }), { id: 4, status: CHAT_STATUS.waiting });
  assert.equal(parseConversation({ id: 4, status: "Active" }).status, "active");
  assert.equal(parseConversation({ id: 4, status: "Closed" }).status, "closed");
  for (const bad of [null, {}, { id: "4", status: "Waiting" }, { id: 0, status: "Waiting" }, { id: 4, status: "Gone" }, { id: 4, status: "none" }]) {
    assert.equal(parseConversation(bad), null);
  }
});

test("a message keeps only what the screen shows and drops broken ones", () => {
  assert.deepEqual(parseMessage({ id: 1, sender: "Agent", body: "Hi", sentAt: "t", attachments: [{ id: 2, fileName: "a.pdf", contentType: "x", size: 1 }, { id: "x" }], secret: 1 }),
    { id: 1, sender: "Agent", body: "Hi", sentAt: "t", attachments: [{ id: 2, fileName: "a.pdf", contentType: "x", size: 1 }] });
  assert.deepEqual(parseMessage({ id: 1, sender: "Guest", body: "", sentAt: "t" }).attachments, []);
  for (const bad of [null, { id: 1 }, { id: 0, sender: "G", body: "", sentAt: "t" }, { id: 1, sender: "G", body: 5, sentAt: "t" }]) assert.equal(parseMessage(bad), null);
});

test("merging shows a message once, in server id order", () => {
  const first = mergeMessages([], [message(3), message(1)]);
  assert.deepEqual(first.map(m => m.id), [1, 3]);
  const second = mergeMessages(first, [message(2), message(3, { body: "same id" }), { id: "bad" }]);
  assert.deepEqual(second.map(m => m.id), [1, 2, 3]);
  assert.equal(second[2].body, "same id");
  assert.deepEqual(mergeMessages(second, second).map(m => m.id), [1, 2, 3]);
});

test("the customer's own messages are the guest's and the customer's, not the agent's", () => {
  assert.equal(isOwnMessage(message(1, { sender: "Guest" })), true);
  assert.equal(isOwnMessage(message(1, { sender: "Customer" })), true);
  assert.equal(isOwnMessage(message(1, { sender: "Agent" })), false);
  assert.equal(senderLabel(message(1, { sender: "Agent" })), "Support");
  assert.equal(senderLabel(message(1)), "You");
});

test("a draft is trimmed and must be 1 to 2000 characters", () => {
  assert.equal(draftToSend("  hello  "), "hello");
  assert.equal(draftToSend("   "), null);
  assert.equal(draftToSend(""), null);
  assert.equal(draftToSend(undefined), null);
  assert.equal(draftToSend("a".repeat(MAX_MESSAGE_LENGTH)).length, MAX_MESSAGE_LENGTH);
  assert.equal(draftToSend("a".repeat(MAX_MESSAGE_LENGTH + 1)), null);
  assert.equal(draftToSend(` ${"a".repeat(MAX_MESSAGE_LENGTH)} `).length, MAX_MESSAGE_LENGTH);
});

test("Send works only on a live connection, in an open chat, with a draft, one message at a time", () => {
  const ok = { status: CHAT_STATUS.active, connection: CONNECTION.connected, draft: "hi", sending: false };
  assert.equal(canSend(ok), true);
  assert.equal(canSend({ ...ok, status: CHAT_STATUS.waiting }), true);
  assert.equal(canSend({ ...ok, status: CHAT_STATUS.closed }), false);
  assert.equal(canSend({ ...ok, status: CHAT_STATUS.none }), false);
  assert.equal(canSend({ ...ok, connection: CONNECTION.reconnecting }), false);
  assert.equal(canSend({ ...ok, draft: " " }), false);
  assert.equal(canSend({ ...ok, sending: true }), false);
});

test("the status line says what is happening, connection problems first", () => {
  const live = CONNECTION.connected;
  assert.match(statusLine({ status: CHAT_STATUS.waiting, connection: live }), /Waiting for a support agent/);
  assert.match(statusLine({ status: CHAT_STATUS.active, connection: live }), /agent is with you/);
  assert.match(statusLine({ status: CHAT_STATUS.closed, connection: live }), /closed/);
  assert.equal(statusLine({ status: CHAT_STATUS.none, connection: live }), "");
  assert.match(statusLine({ status: CHAT_STATUS.active, connection: CONNECTION.reconnecting }), /reconnect/);
  assert.match(statusLine({ status: CHAT_STATUS.active, connection: CONNECTION.connecting }), /Connecting/);
  assert.match(statusLine({ status: CHAT_STATUS.active, connection: CONNECTION.failed }), /Could not connect/);
});

test("the status of a hub error is read from the server's 'status: text' message", () => {
  assert.equal(hubErrorStatus(new Error("An unexpected error occurred invoking 'Send' on the server. HubException: 409: Conversation is closed.")), 409);
  assert.equal(hubErrorStatus(new Error("404: Conversation not found.")), 404);
  assert.equal(hubErrorStatus(new Error("Connection closed")), null);
  assert.equal(hubErrorStatus(null), null);
});

test("error messages are written here and never show the server's text", () => {
  assert.match(chatErrorMessage({ status: 409 }), /closed/);
  assert.match(chatErrorMessage(429), /Too many/);
  assert.match(chatErrorMessage({ status: 403 }), /not available for this account/);
  assert.match(chatErrorMessage(new Error("HubException: 400: Use 1–2000 characters.")), /1 and 2000/);
  assert.match(chatErrorMessage({ status: 404 }), /no longer available/);
  assert.equal(chatErrorMessage(new Error("boom <script>")), "Something went wrong. Try again.");
});

test("a server time without a zone is read as UTC", () => {
  assert.equal(messageTime("2026-12-16T12:05:00", "en-GB"), messageTime("2026-12-16T12:05:00Z", "en-GB"));
  assert.equal(messageTime("2026-12-16T12:05:00.123456", "en-GB"), messageTime("2026-12-16T12:05:00.123456Z", "en-GB"));
  assert.match(messageTime("2026-12-16T12:05:00Z", "en-GB"), /^\d{2}:\d{2}$/);
  assert.equal(messageTime("nonsense", "en-GB"), "");
  assert.equal(messageTime(null), "");
});

test("an attachment can go without text, but text that is too long never goes", () => {
  const base = { status: CHAT_STATUS.active, connection: CONNECTION.connected, sending: false };
  assert.equal(canSend({ ...base, draft: "", hasFile: true }), true);
  assert.equal(canSend({ ...base, draft: "", hasFile: false }), false);
  assert.equal(canSend({ ...base, draft: "a".repeat(MAX_MESSAGE_LENGTH + 1), hasFile: true }), false);
  assert.equal(canSend({ ...base, draft: "", hasFile: true, sending: true }), false);
  assert.equal(canSend({ ...base, draft: "", hasFile: true, status: CHAT_STATUS.closed }), false);
});

test("a restored conversation can be written in, and says it was restored", () => {
  assert.equal(canSend({ status: CHAT_STATUS.open, connection: CONNECTION.connected, draft: "hi", sending: false }), true);
  assert.match(statusLine({ status: CHAT_STATUS.open, connection: CONNECTION.connected }), /restored/);
  assert.equal(parseConversation({ id: 4, status: "open" }), null); // "open" is never something the server says.
});

test("a conversation has ended for the customer when it is closed (409) or no longer theirs (404)", () => {
  assert.equal(conversationEnded({ status: 409 }), true);
  assert.equal(conversationEnded({ status: 404 }), true);
  assert.equal(conversationEnded(new Error("HubException: 404: Conversation not found.")), true);
  assert.equal(conversationEnded(new Error("HubException: 409: Conversation is closed.")), true);
  assert.equal(conversationEnded({ status: 429 }), false);
  assert.equal(conversationEnded(new Error("Connection closed")), false);
});

test("a Closed event for this conversation turns the screen to the closed state, and nothing else does", () => {
  assert.deepEqual(closedUpdate(5, { id: 5, status: CHAT_STATUS.closed }), { status: CHAT_STATUS.closed, error: null });
  assert.equal(closedUpdate(5, { id: 6, status: CHAT_STATUS.closed }), null);
  assert.equal(closedUpdate(5, { id: 5, status: CHAT_STATUS.active }), null);
  assert.equal(closedUpdate(null, { id: 5, status: CHAT_STATUS.closed }), null);
  assert.equal(closedUpdate(5, null), null);
});
