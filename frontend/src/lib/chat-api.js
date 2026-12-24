// The support chat client (SCRUM-228). REST starts a conversation; SignalR (/hubs/support, docs/support-chat.md) carries the
// live messages. Identity is the account cookie or the HttpOnly guest-chat cookie the browser sends by itself:
// nothing about who the user is, and no guest credential, is read or stored here.
import { HubConnectionBuilder, HttpTransportType, LogLevel } from "@microsoft/signalr";
import { parseConversation, parseMessage } from "./chat-state.js";

export const HUB_URL = "/hubs/support";
const REQUEST_TIMEOUT_MS = 10000;
const HISTORY_PAGE_LIMIT = 20; // 50 messages a page; a chat longer than this is shown from its start and the rest loads later.

export class ChatError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ChatError";
    this.status = status; // The HTTP status, or undefined when the response was unusable.
  }
}

/** Starts a conversation for the signed-in customer or the guest; csrfToken is a fresh token for the current identity. */
export async function startConversation(csrfToken, { signal } = {}) {
  const response = await fetch("/api/chat/conversations", {
    method: "POST",
    headers: { Accept: "application/json", "X-CSRF-TOKEN": csrfToken },
    signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) throw new ChatError("Could not start the conversation.", response.status);
  let body;
  try {
    body = await response.json();
  } catch {
    throw new ChatError("Invalid chat response.");
  }
  const conversation = parseConversation(body);
  if (!conversation) throw new ChatError("Invalid chat response.");
  return conversation;
}

/**
 * The live connection. build is only replaced in tests. The handlers are called with parsed data:
 * onMessage(conversationId, message), onClaimed(conversation), onClosed(conversation), onState("connecting"|"connected"|"reconnecting"|"failed").
 */
export function createChatClient({ onMessage, onClaimed, onClosed, onState, build = defaultBuild } = {}) {
  const connection = build();
  connection.on("Message", (conversationId, raw) => {
    const message = parseMessage(raw);
    if (Number.isInteger(conversationId) && message) onMessage?.(conversationId, message);
  });
  connection.on("Claimed", raw => {
    const conversation = parseConversation(raw);
    if (conversation) onClaimed?.(conversation);
  });
  // The agent closed the conversation: the server sends the ChatView to everyone in the room (SCRUM-231, SCRUM-241).
  connection.on("Closed", raw => {
    const conversation = parseConversation(raw);
    if (conversation) onClosed?.(conversation);
  });
  connection.onreconnecting(() => onState?.("reconnecting"));
  connection.onreconnected(() => onState?.("connected"));
  connection.onclose(() => onState?.("failed"));

  return {
    async start() {
      onState?.("connecting");
      try {
        await connection.start();
        onState?.("connected");
      } catch (error) {
        onState?.("failed");
        throw error;
      }
    },
    stop: () => connection.stop(),
    /** Joins the conversation. Returns its status when the server sends one (a ChatView), otherwise null. */
    async join(id) {
      return parseConversation(await connection.invoke("Join", id));
    },
    async send(id, body) {
      const message = parseMessage(await connection.invoke("Send", id, body));
      if (!message) throw new ChatError("Invalid chat response.");
      return message;
    },
    /** Every message after afterId, page by page; the server returns 50 a page and the cursor of the next one. */
    async history(id, afterId = 0) {
      const messages = [];
      let cursor = afterId;
      for (let page = 0; page < HISTORY_PAGE_LIMIT && cursor != null; page += 1) {
        const result = await connection.invoke("History", id, cursor);
        for (const raw of Array.isArray(result?.messages) ? result.messages : []) {
          const message = parseMessage(raw);
          if (message) messages.push(message);
        }
        cursor = Number.isInteger(result?.nextAfterId) ? result.nextAfterId : null;
      }
      return messages;
    }
  };
}

// Cookies and CSRF come with the same-origin request, and the hub rejects any other origin. Reconnects wait 0, 2, 5, 10 s.
function defaultBuild() {
  return new HubConnectionBuilder()
    .withUrl(HUB_URL, { transport: HttpTransportType.WebSockets | HttpTransportType.LongPolling })
    .withAutomaticReconnect([0, 2000, 5000, 10000])
    .configureLogging(LogLevel.None)
    .build();
}
