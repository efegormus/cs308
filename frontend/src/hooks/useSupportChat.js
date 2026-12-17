// The state of the customer's support chat (SCRUM-228). It lives in the Layout, which stays mounted while the customer
// moves between pages, so the open conversation and its connection are kept. Contract: docs/support-chat.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { createChatClient, startConversation } from "../lib/chat-api.js";
import { CHAT_STATUS, CONNECTION, canSend, chatErrorMessage, draftToSend, hubErrorStatus, mergeMessages } from "../lib/chat-state.js";

const INITIAL = { conversationId: null, status: CHAT_STATUS.none, connection: CONNECTION.idle, messages: [], starting: false, sending: false, error: null };

export default function useSupportChat() {
  const { account, csrfToken } = useAuth();
  const [state, setState] = useState(INITIAL);
  const client = useRef(null);
  const conversationId = useRef(null);
  const lastMessageId = useRef(0);
  const starting = useRef(false);
  const identity = account?.id ?? null; // Messages belong to one identity: another login must never see them.

  const patch = useCallback(changes => setState(current => ({ ...current, ...changes })), []);

  const stop = useCallback(() => {
    const old = client.current;
    client.current = null; conversationId.current = null; lastMessageId.current = 0; starting.current = false;
    old?.stop().catch(() => {});
  }, []);

  const addMessages = useCallback(incoming => {
    setState(current => {
      const messages = mergeMessages(current.messages, incoming);
      lastMessageId.current = messages.at(-1)?.id ?? 0;
      return { ...current, messages };
    });
  }, []);

  // After the transport reconnects the server has forgotten the room, so join again and read what was missed.
  const recover = useCallback(async () => {
    const id = conversationId.current;
    const live = client.current;
    if (!live || id == null) return;
    try {
      await live.join(id);
      addMessages(await live.history(id, lastMessageId.current));
      patch({ error: null });
    } catch (error) {
      patch({ error: chatErrorMessage(error) });
    }
  }, [addMessages, patch]);

  const begin = useCallback(async () => {
    if (starting.current || conversationId.current != null) return;
    starting.current = true;
    patch({ ...INITIAL, starting: true, connection: CONNECTION.connecting });
    let created = null;
    try {
      created = await startConversation(await csrfToken());
      conversationId.current = created.id;
      const live = createChatClient({
        onMessage: (id, message) => { if (id === conversationId.current) addMessages([message]); },
        onClaimed: conversation => { if (conversation.id === conversationId.current) patch({ status: conversation.status }); },
        onState: connection => {
          patch({ connection });
          if (connection === CONNECTION.connected && conversationId.current != null && client.current === live) recover();
        }
      });
      client.current = live;
      await live.start();
      await live.join(created.id);
      patch({ conversationId: created.id, status: created.status, starting: false, connection: CONNECTION.connected });
      addMessages(await live.history(created.id));
    } catch (error) {
      stop();
      patch({ ...INITIAL, connection: created ? CONNECTION.failed : CONNECTION.idle, error: chatErrorMessage(error) });
    }
  }, [addMessages, csrfToken, patch, recover, stop]);

  const send = useCallback(async draft => {
    const body = draftToSend(draft);
    const live = client.current;
    const id = conversationId.current;
    if (body == null || !live || id == null) return false;
    patch({ sending: true, error: null });
    try {
      addMessages([await live.send(id, body)]);
      patch({ sending: false });
      return true;
    } catch (error) {
      patch({ sending: false, error: chatErrorMessage(error), ...(hubErrorStatus(error) === 409 ? { status: CHAT_STATUS.closed } : {}) });
      return false;
    }
  }, [addMessages, patch]);

  // A new conversation after the old one closed (or the connection failed for good).
  const restart = useCallback(() => { stop(); setState(INITIAL); return begin(); }, [begin, stop]);

  // Another account (login, logout) or leaving the app ends the connection and clears the messages.
  useEffect(() => () => { stop(); setState(INITIAL); }, [identity, stop]);

  return { ...state, begin, send, restart, canSend: draft => canSend({ status: state.status, connection: state.connection, draft, sending: state.sending }) };
}
