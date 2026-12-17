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

const file = (id, fileName, contentType, size = 2048) => ({ id, fileName, contentType, size });
const renderIn = (messages, conversationId = 5) => renderToStaticMarkup(h(ChatTranscript, { messages, conversationId }));

test("an attachment-only message shows the file with download and open links, and no empty bubble", () => {
  const html = renderIn([message(1, { body: "", attachments: [file(7, "bill.pdf", "application/pdf")] })]);
  assert.match(html, /bill\.pdf \(2 KB\)/);
  assert.match(html, /href="\/api\/chat\/conversations\/5\/attachments\/7"[^>]*download="bill\.pdf"/);
  assert.match(html, /href="\/api\/chat\/conversations\/5\/attachments\/7\?inline=true"[^>]*rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /<p class="chat-body"><\/p>/);
  assert.doesNotMatch(html, /<img|<video/);
});

test("images are previewed and videos play inline, both from the authorized address", () => {
  const html = renderIn([message(1, { attachments: [file(8, "photo.png", "image/png"), file(9, "clip.mp4", "video/mp4")] })]);
  assert.match(html, /<img src="\/api\/chat\/conversations\/5\/attachments\/8\?inline=true" alt="photo\.png"/);
  assert.match(html, /<video src="\/api\/chat\/conversations\/5\/attachments\/9\?inline=true" controls=""/);
});

test("a file name that looks like markup is text, and a server path never becomes an address", () => {
  const html = renderIn([message(1, { attachments: [file(3, "<img src=x onerror=1>.pdf", "application/pdf"), { id: "../../x", fileName: "evil.pdf", contentType: "x", size: 1 }] })]);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=1&gt;\.pdf/);
  assert.doesNotMatch(html, /\.\.\/\.\.\/x/);
});
