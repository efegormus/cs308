import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ChatTranscript from "./ChatTranscript.js";

const message = (id, extra = {}) => ({ id, sender: "Guest", body: `m${id}`, sentAt: "2026-12-16T12:00:00Z", attachments: [], ...extra });
const render = messages => renderToStaticMarkup(h(ChatTranscript, { messages }));

test("an empty chat explains what to do and is still a live log", () => {
  const html = render([]);
  assert.match(html, /role="log"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /Write your first message/);
});

test("messages show who wrote them, in the order given, and mark the customer's own", () => {
  const html = render([message(1), message(2, { sender: "Agent", body: "How can I help?" })]);
  assert.match(html, /chat-message chat-message--own/);
  assert.match(html, /You · /);
  assert.match(html, /Support · /);
  assert.ok(html.indexOf("m1") < html.indexOf("How can I help?"));
});

test("markup in a message is shown as text, never run", () => {
  const html = render([message(1, { body: "<img src=x onerror=alert(1)><script>boom()</script>" })]);
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test("an attachment-only message shows the file name instead of an empty bubble", () => {
  const html = render([message(1, { body: "", attachments: [{ id: 1, fileName: "bill.pdf", contentType: "application/pdf", size: 1 }] })]);
  assert.match(html, /Attachment: bill\.pdf/);
  assert.doesNotMatch(html, /<p class="chat-body"><\/p>/);
});
