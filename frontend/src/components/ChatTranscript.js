// The messages of the support chat (SCRUM-228, attachments SCRUM-236). Plain JavaScript so the Node runner can render it. Text
// goes in as text children, never as HTML, so a message that looks like markup is shown as typed. An attachment is shown from
// the address built out of the two numbers; the file name is only text, and the address is never taken from the server.
import { createElement as h } from "react";
import { attachmentKind, attachmentUrl, formatSize } from "../lib/chat-attachments.js";
import { isOwnMessage, messageTime, senderLabel } from "../lib/chat-state.js";

function attachmentView(conversationId, attachment) {
  const download = attachmentUrl(conversationId, attachment.id);
  const inline = attachmentUrl(conversationId, attachment.id, { inline: true });
  if (!download) return h("p", { key: attachment.id, className: "chat-body" }, attachment.fileName);
  const kind = attachmentKind(attachment.contentType);
  const size = formatSize(attachment.size);
  return h("div", { key: attachment.id, className: "chat-attachment" },
    kind === "image" && h("a", { href: inline, target: "_blank", rel: "noopener noreferrer", className: "chat-attachment-preview" },
      h("img", { src: inline, alt: attachment.fileName, loading: "lazy" })),
    kind === "video" && h("video", { src: inline, controls: true, preload: "metadata", "aria-label": attachment.fileName }),
    h("p", { className: "chat-attachment-name" }, attachment.fileName, size && ` (${size})`),
    h("p", { className: "chat-attachment-actions" },
      h("a", { href: download, download: attachment.fileName }, "Download"),
      kind !== "video" && h("a", { href: inline, target: "_blank", rel: "noopener noreferrer" }, "Open")));
}

export default function ChatTranscript({ messages = [], conversationId = null, logRef } = {}) {
  return h("div", { className: "chat-log", role: "log", "aria-live": "polite", "aria-label": "Conversation", tabIndex: 0, ref: logRef },
    messages.length === 0
      ? h("p", { className: "chat-empty" }, "Write your first message below. A support agent will answer here.")
      : messages.map(message => h("div", { key: message.id, className: `chat-message${isOwnMessage(message) ? " chat-message--own" : ""}` },
        h("p", { className: "chat-meta" }, senderLabel(message), " · ", messageTime(message.sentAt)),
        message.body !== "" && h("p", { className: "chat-body" }, message.body),
        message.attachments.map(attachment => attachmentView(conversationId, attachment)))));
}
