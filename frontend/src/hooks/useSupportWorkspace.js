// State and SignalR connection of the support agent workspace (SCRUM-229, SCRUM-237). The contract is docs/support-chat.md.
// The browser keeps no chat store of its own: the server is the truth, History is reloaded after every reconnect and the
// server's message id removes duplicates. Private data (messages, customer context) is dropped when another
// conversation is opened and when the connection or the session ends.
import { useCallback, useEffect, useRef, useState } from "react";
import { HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import {
  hubErrorNote, isClosed, isSessionLoss, mergeMessages, missedChats, nextCursor, noteMessageTime, parseChat, parseChats, parseContext, parseMessage
} from "../lib/support-chat.js";

const RETRY_DELAYS = [0, 2000, 5000, 10000, 20000, 30000];
const MAX_PAGES = 40; // 50 messages per page: more than the 2000-character chats an agent reads in one sitting.

const upsert = (list, chat) => [...list.filter(item => item.id !== chat.id), chat].sort((a, b) => a.id - b.id);
const mergeChat = (known, update) => ({ ...known, ...update, isGuest: known.isGuest, customerName: known.customerName,
  claimedAt: update.claimedAt ?? known.claimedAt, lastMessageAt: known.lastMessageAt });

export function useSupportWorkspace({ onSessionLost } = {}) {
  const [connection, setConnection] = useState("connecting"); // connecting | connected | reconnecting | closed
  const [queue, setQueue] = useState({ state: "loading", chats: [] });
  const [assigned, setAssigned] = useState({ state: "loading", chats: [] });
  const [selectedId, setSelectedId] = useState(null);
  const [thread, setThread] = useState({ state: "idle", messages: [] }); // idle | loading | ready | error
  const [context, setContext] = useState({ state: "idle", data: null }); // idle | loading | ready | error
  const [unread, setUnread] = useState(() => new Set());
  const [notice, setNotice] = useState(null);
  const hub = useRef(null);
  const selected = useRef(null);
  const seen = useRef(new Map()); // the newest message time known for each chat, to notice what a lost connection missed
  const contextRequest = useRef(0); // invalidate earlier loads, even when reopening the same chat
  const lostRef = useRef(onSessionLost);
  lostRef.current = onSessionLost;

  const fail = useCallback((error, action) => {
    if (isSessionLoss(error)) lostRef.current?.();
    setNotice(hubErrorNote(error, action));
  }, []);

  const loadQueue = useCallback(async () => {
    try {
      const chats = [];
      let after = 0;
      for (let page = 0; page < 4; page += 1) {
        const rows = parseChats(await hub.current.invoke("Queue", after));
        chats.push(...rows);
        if (rows.length < 50) break;
        after = rows.at(-1).id;
      }
      setQueue({ state: "ready", chats });
    } catch (error) {
      if (isSessionLoss(error)) lostRef.current?.();
      setQueue(previous => ({ ...previous, state: "error" }));
    }
  }, []);

  // The agent's own conversations, active and closed (Assigned, SCRUM-231), so the list survives a reload. 50 a page.
  const loadAssigned = useCallback(async () => {
    try {
      const chats = [];
      let after = 0;
      for (let page = 0; page < 10 && after !== null; page += 1) {
        const result = await hub.current.invoke("Assigned", "all", after);
        chats.push(...parseChats(result));
        after = nextCursor(result);
      }
      setAssigned({ state: "ready", chats });
      const missed = missedChats(seen.current, chats, selected.current);
      if (missed.length > 0) setUnread(previous => new Set([...previous, ...missed]));
      return chats;
    } catch (error) {
      if (isSessionLoss(error)) lostRef.current?.();
      setAssigned(previous => ({ ...previous, state: "error" }));
      return [];
    }
  }, []);

  const loadHistory = useCallback(async (id, after = 0) => {
    let cursor = after;
    for (let page = 0; page < MAX_PAGES && cursor !== null; page += 1) {
      const result = await hub.current.invoke("History", id, cursor);
      if (selected.current !== id) return; // another conversation was opened meanwhile
      const messages = (result?.messages ?? []).map(parseMessage).filter(Boolean);
      for (const message of messages) noteMessageTime(seen.current, id, message.sentAt);
      setThread(previous => ({ state: "ready", messages: mergeMessages(previous.messages, messages) }));
      cursor = Number.isSafeInteger(result?.nextAfterId) ? result.nextAfterId : null;
    }
  }, []);

  const loadContext = useCallback(async id => {
    setContext({ state: "loading", data: null });
    const request = ++contextRequest.current;
    try {
      const data = parseContext(await hub.current.invoke("CustomerContext", id));
      if (selected.current !== id || request !== contextRequest.current) return;
      setContext(data ? { state: "ready", data } : { state: "error", data: null });
    } catch (error) {
      if (selected.current !== id || request !== contextRequest.current) return;
      if (isSessionLoss(error)) lostRef.current?.();
      setContext({ state: "error", data: null });
    }
  }, []);

  const select = useCallback(async id => {
    selected.current = id;
    setSelectedId(id);
    setThread({ state: id === null ? "idle" : "loading", messages: [] });
    contextRequest.current++;
    setContext({ state: "idle", data: null }); // the previous customer's data is gone before the next one's arrives
    setNotice(null);
    if (id === null) return;
    setUnread(previous => { const next = new Set(previous); next.delete(id); return next; });
    try {
      await hub.current.invoke("Join", id);
      await loadHistory(id);
      if (selected.current === id) loadContext(id);
    } catch (error) {
      if (selected.current !== id) return;
      fail(error, "Opening this conversation");
      setThread({ state: "error", messages: [] });
    }
  }, [fail, loadContext, loadHistory]);

  // Runs on every new connection: the server forgets the queue watch and all rooms with the old one. The agent joins every
  // active chat, not only the open one, so a message in any of them shows the unread mark. The list is read again after
  // joining, for a message that arrived between the first read and the join. Joining twice is harmless.
  const subscribe = useCallback(async () => {
    const connected = hub.current;
    await connected.invoke("WatchQueue");
    const [, chats] = await Promise.all([loadQueue(), loadAssigned()]);
    const active = chats.filter(chat => !isClosed(chat));
    if (active.length > 0) {
      await Promise.allSettled(active.map(chat => connected.invoke("Join", chat.id)));
      await loadAssigned();
    }
    const id = selected.current;
    if (id === null) return;
    await connected.invoke("Join", id);
    await loadHistory(id, 0); // merging by server id removes the duplicates
    if (selected.current === id) loadContext(id); // the customer may have made changes while disconnected
  }, [loadAssigned, loadContext, loadHistory, loadQueue]);

  // A connection that drops while subscribing is reported by onreconnecting or onclose; only other failures count here.
  const trySubscribe = useCallback(async () => {
    const connected = hub.current;
    try {
      await subscribe();
    } catch (error) {
      if (connected.state !== HubConnectionState.Connected) return;
      setQueue(previous => ({ ...previous, state: "error" }));
      setAssigned(previous => ({ ...previous, state: "error" }));
      fail(error, "Loading your chats");
    }
  }, [fail, subscribe]);

  useEffect(() => {
    const connectionToHub = new HubConnectionBuilder().withUrl("/hubs/support")
      .withAutomaticReconnect(RETRY_DELAYS).configureLogging(LogLevel.None).build();
    hub.current = connectionToHub;
    let disposed = false;

    connectionToHub.on("QueueChanged", () => loadQueue());
    connectionToHub.on("Message", (conversationId, raw) => {
      const message = parseMessage(raw);
      if (!message) return;
      noteMessageTime(seen.current, conversationId, message.sentAt);
      if (conversationId === selected.current) setThread(previous => ({ state: "ready", messages: mergeMessages(previous.messages, [message]) }));
      else if (message.sender !== "Agent") setUnread(previous => new Set(previous).add(conversationId));
    });
    // Claimed and Closed carry a ChatView without the customer's name, so a known row keeps the name it already has.
    const refresh = raw => {
      const chat = parseChat(raw);
      if (chat) setAssigned(previous => (previous.chats.some(item => item.id === chat.id)
        ? { ...previous, chats: upsert(previous.chats, mergeChat(previous.chats.find(item => item.id === chat.id), chat)) } : previous));
    };
    connectionToHub.on("Claimed", refresh);
    connectionToHub.on("Closed", refresh);

    connectionToHub.onreconnecting(() => setConnection("reconnecting"));
    connectionToHub.onreconnected(() => {
      setConnection("connected");
      return trySubscribe();
    });
    connectionToHub.onclose(error => {
      if (disposed) return;
      setConnection("closed"); // the page says so next to the Reconnect button
      if (error && isSessionLoss(error)) lostRef.current?.();
    });

    connectionToHub.start().then(() => {
      if (disposed) return;
      setConnection("connected");
      trySubscribe();
    }, error => {
      if (disposed) return;
      setConnection("closed");
      if (isSessionLoss(error)) lostRef.current?.();
      setQueue(previous => ({ ...previous, state: "error" }));
      setAssigned(previous => ({ ...previous, state: "error" }));
    });

    return () => {
      disposed = true;
      selected.current = null;
      connectionToHub.stop();
    };
  }, [loadQueue, trySubscribe]);

  const claim = useCallback(async id => {
    setNotice(null);
    try {
      const chat = parseChat(await hub.current.invoke("Claim", id));
      if (chat) {
        setAssigned(previous => ({ ...previous, state: "ready", chats: upsert(previous.chats, chat) }));
        setQueue(previous => ({ ...previous, chats: previous.chats.filter(item => item.id !== id) }));
        await Promise.all([select(id), loadAssigned()]); // the list adds the customer's name to the new row
      }
      return Boolean(chat);
    } catch (error) {
      fail(error, "Claiming");
      await loadQueue(); // the loser of a race sees the real queue straight away
      return false;
    }
  }, [fail, loadAssigned, loadQueue, select]);

  const send = useCallback(async (id, body) => {
    try {
      const message = parseMessage(await hub.current.invoke("Send", id, body));
      if (message) noteMessageTime(seen.current, id, message.sentAt);
      if (message && selected.current === id) setThread(previous => ({ state: "ready", messages: mergeMessages(previous.messages, [message]) }));
      return true;
    } catch (error) {
      fail(error, "Sending");
      return false;
    }
  }, [fail]);

  const addMessage = useCallback((id, message) => {
    noteMessageTime(seen.current, id, message.sentAt);
    if (selected.current === id) setThread(previous => ({ state: "ready", messages: mergeMessages(previous.messages, [message]) }));
  }, []);

  const close = useCallback(async id => {
    try {
      const closed = parseChat(await hub.current.invoke("Close", id)); // idempotent: closing twice returns the same view
      setAssigned(previous => ({ ...previous, chats: previous.chats.map(chat => (chat.id === id
        ? { ...chat, status: "Closed", closedAt: closed?.closedAt ?? chat.closedAt } : chat)) }));
      return true;
    } catch (error) {
      fail(error, "Closing");
      return false;
    }
  }, [fail]);

  const reconnect = useCallback(async () => {
    setConnection("connecting");
    setNotice(null);
    try {
      await hub.current.start();
    } catch (error) {
      setConnection("closed");
      if (isSessionLoss(error)) fail(error, "Reconnecting");
      return false;
    }
    setConnection("connected");
    await trySubscribe();
    return true;
  }, [fail, trySubscribe]);

  return {
    connection, queue, assigned, selectedId, thread, context, unread, notice, dismissNotice: () => setNotice(null),
    select, claim, send, addMessage, close, reconnect, reloadQueue: loadQueue, reloadContext: loadContext
  };
}
