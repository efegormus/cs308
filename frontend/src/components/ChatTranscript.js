// The messages of the support chat (SCRUM-228). Plain JavaScript so the Node runner can render it. Text goes in as text
// children, never as HTML, so a message that looks like markup is shown as typed.
import { createElement as h } from "react";
import { isOwnMessage, messageTime, senderLabel } from "../lib/chat-state.js";

export default function ChatTranscript({ messages = [], logRef } = {}) {
  return h("div", { className: "chat-log", role: "log", "aria-live": "polite", "aria-label": "Conversation", tabIndex: 0, ref: logRef },
    messages.length === 0
      ? h("p", { className: "chat-empty" }, "Write your first message below. A support agent will answer here.")
      : messages.map(message => h("div", { key: message.id, className: `chat-message${isOwnMessage(message) ? " chat-message--own" : ""}` },
        h("p", { className: "chat-meta" }, senderLabel(message), " · ", messageTime(message.sentAt)),
        message.body !== "" && h("p", { className: "chat-body" }, message.body),
        message.attachments.length > 0 && h("p", { className: "chat-body chat-attachments" }, `Attachment: ${message.attachments.map(a => a.fileName).join(", ")}`))));
}
