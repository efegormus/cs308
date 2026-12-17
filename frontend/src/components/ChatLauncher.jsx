import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import useSupportChat from "../hooks/useSupportChat.js";
import { CHAT_STATUS, CONNECTION, MAX_MESSAGE_LENGTH, chatAvailableFor, statusLine } from "../lib/chat-state.js";
import ChatTranscript from "./ChatTranscript.js";
import { ErrorState, LoadingState } from "./RequestStates.js";
import Button from "./ui/Button.jsx";
import "../styles/chat.css";

// The support launcher (SCRUM-228, requirement 13): one round button on every page for guests and customers, opening a
// text chat with a support agent. Staff accounts do not get it. The chat state is in useSupportChat (kept by the Layout).
export default function ChatLauncher() {
  const { account, authReady } = useAuth();
  if (!authReady || !chatAvailableFor(account)) return null;
  return <ChatWidget />;
}

function ChatWidget() {
  const chat = useSupportChat();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const titleId = useId();
  const launcher = useRef(null);
  const field = useRef(null);
  const log = useRef(null);

  // Opening the panel starts the conversation the first time; a failed start can be tried again from the panel.
  useEffect(() => {
    if (open && chat.status === CHAT_STATUS.none && !chat.starting && chat.error == null) chat.begin();
  }, [open, chat.status, chat.starting, chat.error, chat.begin]);

  // The text field gets the focus when the panel opens, once the conversation has started.
  useEffect(() => { if (open && !chat.starting) field.current?.focus(); }, [open, chat.starting]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [chat.messages, open]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (!chat.canSend(draft)) return;
    if (await chat.send(draft)) setDraft("");
    field.current?.focus();
  }

  function onKeyDown(event) {
    if (event.key === "Escape") close();
  }

  const closed = chat.status === CHAT_STATUS.closed;
  const line = statusLine(chat);
  const failedStart = chat.status === CHAT_STATUS.none && chat.error != null && !chat.starting;

  return (
    <div className="chat-widget" onKeyDown={onKeyDown}>
      {open && (
        <section className="chat-panel" role="dialog" aria-labelledby={titleId}>
          <header className="chat-header">
            <h2 id={titleId}>Customer support</h2>
            <button type="button" className="chat-close" aria-label="Close support chat" onClick={close}>×</button>
          </header>
          {chat.starting && <LoadingState label="Starting the conversation…" />}
          {failedStart && <ErrorState error={new Error("chat")} message={chat.error} onRetry={chat.begin} />}
          {!chat.starting && !failedStart && (
            <>
              <p className="chat-status" role="status">{line}</p>
              <ChatTranscript messages={chat.messages} logRef={log} />
              {chat.error != null && <p className="chat-error" role="alert">{chat.error}</p>}
              {closed
                ? <Button variant="secondary" className="chat-restart" onClick={chat.restart}>Start a new conversation</Button>
                : (
                  <form className="chat-form" onSubmit={submit}>
                    <label htmlFor={`${titleId}-message`}>Message</label>
                    <textarea id={`${titleId}-message`} ref={field} rows={2} maxLength={MAX_MESSAGE_LENGTH} value={draft}
                      disabled={chat.sending} onChange={event => setDraft(event.target.value)}
                      onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(event); } }} />
                    <Button type="submit" disabled={!chat.canSend(draft)}>{chat.sending ? "Sending…" : "Send"}</Button>
                  </form>
                )}
            </>
          )}
        </section>
      )}
      <button ref={launcher} type="button" className="chat-launcher" aria-expanded={open} aria-haspopup="dialog"
        onClick={() => (open ? close() : setOpen(true))}>
        <span aria-hidden="true" className="chat-launcher-icon">💬</span>
        <span className="chat-launcher-label">{open ? "Close chat" : "Chat with support"}</span>
      </button>
    </div>
  );
}
