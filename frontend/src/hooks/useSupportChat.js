// The state of the customer's support chat (SCRUM-228). It lives in the Layout, which stays mounted while the customer
// moves between pages, so the open conversation and its connection are kept. Contract: docs/support-chat.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { createChatClient, startConversation } from "../lib/chat-api.js";
import { uploadAttachment, uploadErrorMessage } from "../lib/chat-attachments.js";
import { browserStorage, chatIdentity, clearResume, loadResume, saveResume } from "../lib/chat-resume.js";
import { CHAT_STATUS, CONNECTION, canSend, chatErrorMessage, closedUpdate, conversationEnded, draftToSend, mergeMessages } from "../lib/chat-state.js";

const INITIAL = { conversationId: null, status: CHAT_STATUS.none, connection: CONNECTION.idle, messages: [], starting: false, sending: false, progress: null, error: null };

export default function useSupportChat() {
  const { account, csrfToken } = useAuth();
  const [state, setState] = useState(INITIAL);
  const client = useRef(null);
  const conversationId = useRef(null);
  const lastMessageId = useRef(0);
  const starting = useRef(false);
  const identity = account?.id ?? null; // Messages belong to one identity: another login must never see them.
  const uploadAbort = useRef(null);

  const patch = useCallback(changes => setState(current => ({ ...current, ...changes })), []);

  const stop = useCallback(() => {
    const old = client.current;
    client.current = null; conversationId.current = null; lastMessageId.current = 0; starting.current = false;
    uploadAbort.current?.abort(); uploadAbort.current = null;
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
      const joined = await live.join(id);
      if (client.current !== live) return;
      if (joined?.status === CHAT_STATUS.closed) clearResume(browserStorage());
      if (joined) patch({ status: joined.status });
      const missed = await live.history(id, lastMessageId.current);
      if (client.current !== live) return;
      addMessages(missed);
      patch({ error: null });
    } catch (error) {
      patch({ error: chatErrorMessage(error) });
    }
  }, [addMessages, patch]);

  // Connects and joins a conversation, then loads what was said. Used for a new conversation and for taking one up again.
  const connect = useCallback(async (id, knownStatus) => {
    conversationId.current = id;
    let subscribed = false;
    const live = createChatClient({
      onMessage: (conversation, message) => { if (conversation === conversationId.current) addMessages([message]); },
      onClaimed: conversation => { if (conversation.id === conversationId.current) patch({ status: conversation.status }); },
      onClosed: conversation => {
        const update = closedUpdate(conversationId.current, conversation);
        if (update) { clearResume(browserStorage()); patch(update); }
      },
      onState: connection => {
        if (client.current !== live) return;
        patch({ connection });
        if (subscribed && connection === CONNECTION.connected) recover();
      }
    });
    client.current = live;
    await live.start();
    if (client.current !== live) return;
    const joined = await live.join(id);
    if (client.current !== live) return;
    subscribed = true;
    if (joined?.status === CHAT_STATUS.closed) clearResume(browserStorage());
    patch({ conversationId: id, status: joined?.status ?? knownStatus, starting: false, connection: CONNECTION.connected });
    const history = await live.history(id);
    if (client.current === live) addMessages(history);
  }, [addMessages, patch, recover]);

  const begin = useCallback(async () => {
    if (starting.current || conversationId.current != null) return;
    starting.current = true;
    patch({ ...INITIAL, starting: true, connection: CONNECTION.connecting });
    const storage = browserStorage();
    const resumeId = loadResume(storage, chatIdentity(account));
    if (resumeId != null) {
      // Take up the conversation this tab was in. If it is no longer this customer's, start a new one below.
      try {
        await connect(resumeId, CHAT_STATUS.open);
        return;
      } catch {
        stop();
        clearResume(storage);
        starting.current = true;
        patch({ ...INITIAL, starting: true, connection: CONNECTION.connecting });
      }
    }
    let created = null;
    try {
      created = await startConversation(await csrfToken());
      saveResume(storage, chatIdentity(account), created.id);
      await connect(created.id, created.status);
    } catch (error) {
      stop();
      patch({ ...INITIAL, connection: created ? CONNECTION.failed : CONNECTION.idle, error: chatErrorMessage(error) });
    }
  }, [account, connect, csrfToken, patch, stop]);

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
      const ended = conversationEnded(error);
      if (ended) clearResume(browserStorage());
      patch({ sending: false, error: chatErrorMessage(error), ...(ended ? { status: CHAT_STATUS.closed } : {}) });
      return false;
    }
  }, [addMessages, patch]);

  // One file (and optional text) as one message, with progress; it can be cancelled and cannot be sent twice at once.
  const sendFile = useCallback(async (file, draft) => {
    const id = conversationId.current;
    if (!file || id == null || uploadAbort.current) return false;
    const text = typeof draft === "string" ? draft.trim() : "";
    const abort = new AbortController();
    uploadAbort.current = abort;
    patch({ sending: true, progress: 0, error: null });
    try {
      addMessages([await uploadAttachment(id, file, text, await csrfToken(), { signal: abort.signal, onProgress: progress => patch({ progress }) })]);
      patch({ sending: false, progress: null });
      return true;
    } catch (error) {
      const ended = conversationEnded(error);
      if (ended) clearResume(browserStorage());
      patch({ sending: false, progress: null, error: abort.signal.aborted ? null : uploadErrorMessage(error), ...(ended ? { status: CHAT_STATUS.closed } : {}) });
      return false;
    } finally {
      if (uploadAbort.current === abort) uploadAbort.current = null;
    }
  }, [addMessages, csrfToken, patch]);

  const cancelUpload = useCallback(() => uploadAbort.current?.abort(), []);

  // A new conversation after the old one closed (or the connection failed for good).
  const restart = useCallback(() => { stop(); clearResume(browserStorage()); setState(INITIAL); return begin(); }, [begin, stop]);

  // Another account (login, logout) or leaving the app ends the connection and clears the messages.
  useEffect(() => () => { stop(); setState(INITIAL); }, [identity, stop]);

  return { ...state, begin, send, sendFile, cancelUpload, restart, canSend: (draft, hasFile = false) => canSend({ status: state.status, connection: state.connection, draft, sending: state.sending, hasFile }) };
}
