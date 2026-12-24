import assert from "node:assert/strict";
import test from "node:test";
import {
  attachmentKind, attachmentUrl, canSend, chatWho, formatFileSize, hubErrorNote, isSessionLoss, mergeMessages, messageDraftNote,
  missedChats, nextCursor, noteMessageTime, parseChat, parseChats, parseContext, parseHubError, parseMessage, senderLabel, validateAttachment
} from "./support-chat.js";
import { UploadError, uploadAttachment, uploadErrorNote } from "./support-upload.js";

const file = (name, type, size = 100) => ({ name, type, size });

test("missedChats finds chats that got a message while this page was not listening", () => {
  const seen = new Map();
  const row = (id, lastMessageAt) => ({ id, lastMessageAt });
  // The first list only sets the starting point, also for a chat without messages.
  assert.deepEqual(missedChats(seen, [row(1, "2026-12-24T10:00:05.12Z"), row(2, null), row(3, "2026-12-24T10:00:05Z")], null), []);
  // The live event and the list may write the same time with or without Z and trailing zeros.
  assert.deepEqual(missedChats(seen, [row(1, "2026-12-24T10:00:05.120000"), row(2, null), row(3, "2026-12-24T10:00:05Z")], null), []);
  // One microsecond later is a new message; the first message of an empty chat counts; the open chat (3) does not.
  assert.deepEqual(missedChats(seen, [row(1, "2026-12-24T10:00:05.120001Z"), row(2, "2026-12-24T10:00:06Z"), row(3, "2026-12-24T10:00:07Z")], 3), [1, 2]);
  assert.deepEqual(missedChats(seen, [row(1, "2026-12-24T10:00:05.120001Z")], null), []); // reported once
  noteMessageTime(seen, 1, "2026-12-24T10:00:09Z"); // received live
  noteMessageTime(seen, 1, "2026-12-24T10:00:01Z"); // an older one never moves the time back
  assert.deepEqual(missedChats(seen, [row(1, "2026-12-24T10:00:09Z")], null), []);
});

test("validateAttachment mirrors the server's type, extension and size rules", () => {
  assert.equal(validateAttachment(file("a.pdf", "application/pdf")), null);
  assert.equal(validateAttachment(file("a.JPEG", "image/jpeg")), null);
  assert.equal(validateAttachment(file("clip.mp4", "video/mp4")), null);
  assert.match(validateAttachment(file("a.svg", "image/svg+xml")), /Send a PDF/);
  assert.match(validateAttachment(file("a.png", "application/pdf")), /Send a PDF/); // MIME and extension must agree
  assert.match(validateAttachment(file("a.pdf", "application/pdf", 0)), /empty/);
  assert.match(validateAttachment(file("a.pdf", "application/pdf", 10 * 1024 * 1024 + 1)), /10 MiB/);
  assert.equal(validateAttachment(file("a.pdf", "application/pdf", 10 * 1024 * 1024)), null);
  assert.match(validateAttachment(null), /Choose a file/);
});

test("formatFileSize and attachment links", () => {
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(2048), "2.0 KB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatFileSize(-1), "");
  assert.equal(attachmentUrl(7, 45), "/api/chat/conversations/7/attachments/45");
  assert.equal(attachmentUrl(7, 45, { inline: true }), "/api/chat/conversations/7/attachments/45?inline=true");
  assert.equal(attachmentUrl("7/../x", 45), null);
  assert.equal(attachmentKind("image/png"), "image");
  assert.equal(attachmentKind("video/webm"), "video");
  assert.equal(attachmentKind("application/pdf"), "file");
  assert.equal(attachmentKind("image/svg+xml"), "file"); // never previewed inline
});

test("parseMessage keeps the documented shape and tolerates text-only messages", () => {
  const text = parseMessage({ id: 1, sender: "Guest", body: "hi", sentAt: "2026-12-16T12:00:00Z" });
  assert.deepEqual(text.attachments, []);
  const withFile = parseMessage({ id: 2, sender: "Agent", body: "", sentAt: "x",
    attachments: [{ id: 45, fileName: "r.pdf", contentType: "application/pdf", size: 1024 }, { id: "bad" }] });
  assert.equal(withFile.attachments.length, 1);
  assert.equal(withFile.attachments[0].fileName, "r.pdf");
  assert.equal(parseMessage({ id: 0, sender: "x", sentAt: "x" }), null);
  assert.equal(parseMessage(null), null);
});

test("mergeMessages removes duplicates by server id and orders by id (reconnect history plus live events)", () => {
  const a = parseMessage({ id: 1, sender: "Guest", body: "a", sentAt: "t" });
  const b = parseMessage({ id: 2, sender: "Agent", body: "b", sentAt: "t" });
  const c = parseMessage({ id: 3, sender: "Guest", body: "c", sentAt: "t" });
  const merged = mergeMessages([a, c], [b, c, a, null]);
  assert.deepEqual(merged.map(message => message.id), [1, 2, 3]);
});

test("parseChat(s) accepts a list or an items page and drops bad rows", () => {
  const row = parseChat({ id: 3, status: "Active", agentId: 9, createdAt: "t", claimedAt: "c", closedAt: null, isGuest: false,
    customerName: "Ada", lastMessageAt: "m", email: "leak@x.com" });
  assert.deepEqual(row, { id: 3, status: "Active", agentId: 9, createdAt: "t", closedAt: null, claimedAt: "c", isGuest: false, customerName: "Ada", lastMessageAt: "m" });
  assert.equal(parseChat({ id: 3 }), null);
  assert.equal(parseChats([{ id: 1, status: "Waiting" }, { nope: true }]).length, 1);
  assert.equal(parseChats({ chats: [{ id: 1, status: "Active" }], nextAfterId: null }).length, 1); // Assigned's page
  assert.deepEqual(parseChats(null), []);
  assert.equal(nextCursor({ chats: [], nextAfterId: 51 }), 51);
  assert.equal(nextCursor({ chats: [], nextAfterId: null }), null);
  assert.equal(chatWho(parseChat({ id: 1, status: "Active", isGuest: true })), "Guest");
  assert.equal(chatWho(parseChat({ id: 1, status: "Active", customerName: "Ada" })), "Ada");
  assert.equal(chatWho(parseChat({ id: 1, status: "Active" })), "Customer");
});

test("parseContext: guest has no account data; customer data is bounded to the documented parts", () => {
  assert.deepEqual(parseContext({ customerId: null }), { guest: true, profile: null, cart: [], orders: [], wishlist: [] });
  const context = parseContext({
    customerId: 5, password: "secret", name: "Ada", email: "a@x.com", taxId: "123",
    cart: [{ productId: 1, name: "Lamp", quantity: 2 }, { name: "no id" }],
    orders: [{ id: 9, status: "InTransit", grandTotal: 120.5, deliveryStatus: "Shipped" }],
    wishlist: [{ productId: 4, name: "Chair" }]
  });
  assert.equal(context.guest, false);
  assert.deepEqual(context.profile, { name: "Ada", email: "a@x.com" });
  assert.equal(context.cart.length, 1);
  assert.equal(context.orders[0].deliveryStatus, "Shipped");
  assert.equal("password" in context, false);
  assert.equal("taxId" in context, false);
  assert.equal(parseContext({ customerId: 5 }).profile, null); // an older server without name and email
  assert.equal(parseContext(null), null);
});

test("parseHubError reads the server's 'status: text' and spots a method the hub does not have yet", () => {
  assert.deepEqual(parseHubError(new Error("409: Conversation already claimed or closed.")),
    { status: 409, message: "Conversation already claimed or closed.", unsupported: false });
  assert.equal(parseHubError(new Error("An unexpected error occurred invoking 'X' on the server. HubException: 404: Conversation not found.")).status, 404);
  assert.equal(parseHubError(new Error("Failed to invoke 'Close' due to an error on the server. HubException: Method does not exist.")).unsupported, true);
  assert.equal(parseHubError(new Error("socket closed")).status, null);
  assert.equal(isSessionLoss(new Error("401: Start a guest session first.")), true);
  assert.equal(isSessionLoss(new Error("409: nope")), false);
});

test("hubErrorNote gives the loser of a claim race a clear sentence and never echoes server text", () => {
  assert.equal(hubErrorNote(new Error("409: Conversation already claimed or closed."), "Claiming"), "Another agent already claimed this conversation.");
  assert.equal(hubErrorNote(new Error("409: Conversation is closed."), "Sending"), "This conversation is closed.");
  assert.match(hubErrorNote(new Error("Method does not exist"), "Closing"), /not available on this server/);
  assert.doesNotMatch(hubErrorNote(new Error("500: SELECT * FROM secret"), "Sending"), /SELECT/);
});

test("composer rules: 1-2000 characters or a file, nothing while busy or closed", () => {
  assert.equal(canSend({ text: "hi", file: null, open: true, busy: false }), true);
  assert.equal(canSend({ text: "  ", file: null, open: true, busy: false }), false);
  assert.equal(canSend({ text: "", file: file("a.pdf", "application/pdf"), open: true, busy: false }), true); // attachment-only
  assert.equal(canSend({ text: "hi", file: null, open: false, busy: false }), false);
  assert.equal(canSend({ text: "hi", file: null, open: true, busy: true }), false);
  assert.equal(canSend({ text: "x".repeat(2001), file: null, open: true, busy: false }), false);
  assert.match(messageDraftNote("x".repeat(2005)), /5 characters over/);
  assert.equal(messageDraftNote("ok"), null);
  assert.equal(senderLabel("Agent"), "You");
  assert.equal(senderLabel("Guest"), "Guest");
});

function fakeRequest({ status, responseText = "", fail = false }) {
  const request = {
    headers: {}, upload: {}, open(method, url) { this.method = method; this.url = url; },
    setRequestHeader(name, value) { this.headers[name] = value; },
    send(form) { this.form = form; queueMicrotask(() => { this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
      if (fail) this.onerror(); else { this.status = status; this.responseText = responseText; this.onload(); } }); },
    abort() { this.onabort(); }
  };
  return request;
}

test("uploadAttachment posts one file with the CSRF header, reports progress and returns the stored message", async () => {
  const request = fakeRequest({ status: 201, responseText: JSON.stringify({ id: 8, sender: "Agent", body: "", sentAt: "t",
    attachments: [{ id: 2, fileName: "a.pdf", contentType: "application/pdf", size: 3 }] }) });
  const seen = [];
  const message = await uploadAttachment(4, file("a.pdf", "application/pdf"), "", "tok", { onProgress: value => seen.push(value), createRequest: () => request });
  assert.equal(request.url, "/api/chat/conversations/4/attachments");
  assert.equal(request.headers["X-CSRF-TOKEN"], "tok");
  assert.equal(request.withCredentials, true);
  assert.deepEqual(seen, [0.5]);
  assert.equal(message.attachments[0].id, 2);
});

test("uploadAttachment maps server statuses to safe sentences", async () => {
  for (const [status, pattern] of [[409, /closed/], [413, /10 MiB/], [415, /PDF/], [429, /Too many/], [400, /not accepted/]]) {
    await assert.rejects(uploadAttachment(1, file("a.pdf", "application/pdf"), "", "t", { createRequest: () => fakeRequest({ status, responseText: "<h1>internal</h1>" }) }),
      error => error instanceof UploadError && error.status === status && pattern.test(error.message) && !/internal/.test(error.message));
  }
  await assert.rejects(uploadAttachment(1, file("a.pdf", "application/pdf"), "", "t", { createRequest: () => fakeRequest({ fail: true }) }), /connection/);
  await assert.rejects(uploadAttachment(1, file("a.pdf", "application/pdf"), "", "t", { createRequest: () => fakeRequest({ status: 201, responseText: "not json" }) }), /not understood/);
  assert.match(uploadErrorNote(500), /failed/);
});
