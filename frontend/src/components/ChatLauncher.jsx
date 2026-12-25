import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import useSupportChat from "../hooks/useSupportChat.js";
import { ACCEPT, fileProblem, formatSize } from "../lib/chat-attachments.js";
import { CHAT_STATUS, MAX_MESSAGE_LENGTH, chatAvailableFor, statusLine } from "../lib/chat-state.js";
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
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const picker = useRef(null);
  const titleId = useId();
  const launcher = useRef(null);
  const field = useRef(null);
  const log = useRef(null);
  const refocus = useRef(false); // Set when a send starts: the field is disabled until the send ends, so it takes the focus back only then.

  // Opening the panel starts the conversation the first time; a failed start can be tried again from the panel.
  useEffect(() => {
    if (open && chat.status === CHAT_STATUS.none && !chat.starting && chat.error == null) chat.begin();
  }, [open, chat.status, chat.starting, chat.error, chat.begin]);

  // The text field gets the focus when the panel opens, once the conversation has started.
  useEffect(() => { if (open && !chat.starting) field.current?.focus(); }, [open, chat.starting]);
  useEffect(() => {
    if (!chat.sending && refocus.current) {
      refocus.current = false;
      field.current?.focus();
    }
  }, [chat.sending]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [chat.messages, open]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (!chat.canSend(draft, file != null)) return;
    refocus.current = true;
    if (await (file ? chat.sendFile(file, draft) : chat.send(draft))) {
      setDraft("");
      clearFile();
    }
  }

  function chooseFile(event) {
    const chosen = event.target.files?.[0] ?? null;
    event.target.value = ""; // The same file can be chosen again after it was removed.
    const problem = chosen ? fileProblem(chosen) : null;
    setFileError(problem);
    setFile(problem ? null : chosen);
  }

  function clearFile() {
    setFile(null);
    setFileError(null);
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
              <ChatTranscript messages={chat.messages} conversationId={chat.conversationId} logRef={log} />
              {chat.error != null && <p className="chat-error" role="alert">{chat.error}</p>}
              {closed
                ? <Button variant="secondary" className="chat-restart" onClick={chat.restart}>Start a new conversation</Button>
                : (
                  <form className="chat-form" onSubmit={submit}>
                    <label htmlFor={`${titleId}-message`}>Message</label>
                    <textarea id={`${titleId}-message`} ref={field} rows={2} maxLength={MAX_MESSAGE_LENGTH} value={draft}
                      disabled={chat.sending} onChange={event => setDraft(event.target.value)}
                      onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(event); } }} />
                    <input ref={picker} type="file" accept={ACCEPT} className="chat-file-input" tabIndex={-1} aria-hidden="true" onChange={chooseFile} />
                    {file == null
                      ? <Button type="button" variant="secondary" disabled={chat.sending} onClick={() => picker.current?.click()}>Attach a file</Button>
                      : (
                        <p className="chat-file">
                          <span className="chat-file-name">{file.name} ({formatSize(file.size)})</span>
                          <button type="button" className="chat-file-remove" disabled={chat.sending} onClick={clearFile}>Remove</button>
                        </p>
                      )}
                    {fileError != null && <p className="chat-error" role="alert">{fileError}</p>}
                    {chat.progress != null && (
                      <div className="chat-progress">
                        <progress max="100" value={chat.progress} aria-label="Upload progress">{chat.progress}%</progress>
                        <span>{chat.progress}%</span>
                        <button type="button" className="chat-file-remove" onClick={chat.cancelUpload}>Cancel</button>
                      </div>
                    )}
                    <Button type="submit" disabled={!chat.canSend(draft, file != null)}>{chat.sending ? (file ? "Uploading…" : "Sending…") : "Send"}</Button>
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
