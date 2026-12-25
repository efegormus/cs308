// The open conversation (SCRUM-229): persisted messages, the composer and, with SCRUM-237, file upload with progress.
// Text goes through the hub (Send); a file goes through the upload endpoint, which also broadcasts the stored message.
// The server id removes any duplicate between the response and the live event. Text is rendered as text only.
import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthProvider.jsx";
import { withCsrfRetry } from "../../lib/add-to-cart.js";
import { formatDateTime } from "../../lib/admin-format.js";
import {
  ATTACHMENT_ACCEPT, canSend, chatWho, formatFileSize, isClosed, MAX_MESSAGE_LENGTH, messageDraftNote, senderLabel, validateAttachment
} from "../../lib/support-chat.js";
import { uploadAttachment, uploadErrorNote } from "../../lib/support-upload.js";
import { ErrorState, LoadingState } from "../RequestStates.js";
import Button from "../ui/Button.jsx";
import SupportAttachments from "./SupportAttachments.jsx";

export default function SupportThread({ chat, thread, headingRef, onSend, onAddMessage, onClose, onSessionLost, onReload }) {
  const { csrfToken, refreshCsrf } = useAuth();
  const inputId = useId();
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [fileNote, setFileNote] = useState(null);
  const [progress, setProgress] = useState(null); // null, or 0..1 while a file uploads
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const log = useRef(null);
  const section = useRef(null);
  const reply = useRef(null);
  const closeButton = useRef(null);
  const keepButton = useRef(null);
  const nextFocus = useRef(null); // the control that takes the focus when the close buttons change places
  const fileInput = useRef(null);
  const open = !isClosed(chat);
  const draftNote = messageDraftNote(text);

  // A different conversation starts with an empty composer: a half-typed reply or a chosen file is never carried over.
  useEffect(() => {
    setText(""); setFile(null); setFileNote(null); setProgress(null); setBusy(false); setConfirmClose(false);
  }, [chat.id]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [thread.messages.length]);

  // Opening a chat (Claim, or one of the agent's own) moves the focus to its heading, because the Claim button is gone by
  // then. The columns are stacked on a narrow screen, so the chat is scrolled into view there too.
  useEffect(() => {
    if (window.matchMedia("(max-width: 900px)").matches) section.current?.scrollIntoView({ block: "start" });
    headingRef.current?.focus({ preventScroll: true });
  }, [chat.id, headingRef]);
  // Close, Keep open and Yes, close each remove the button that was pressed, so the focus goes to the next one.
  useEffect(() => { nextFocus.current?.current?.focus(); nextFocus.current = null; }, [confirmClose]);

  function askToClose(ask, focus) {
    nextFocus.current = focus;
    setConfirmClose(ask);
  }

  function chooseFile(event) {
    const chosen = event.target.files?.[0] ?? null;
    event.target.value = "";
    const note = chosen ? validateAttachment(chosen) : null;
    setFileNote(note);
    setFile(note ? null : chosen);
  }

  async function submit(event) {
    event.preventDefault();
    if (!canSend({ text, file, open, busy })) return;
    setBusy(true); setFileNote(null);
    const body = text.trim();
    if (file) {
      setProgress(0);
      try {
        const message = await withCsrfRetry(token => uploadAttachment(chat.id, file, body, token, { onProgress: setProgress }), csrfToken, refreshCsrf);
        onAddMessage(chat.id, message);
        setText(""); setFile(null);
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) onSessionLost?.();
        setFileNote(error?.status !== undefined ? uploadErrorNote(error.status) : uploadErrorNote(undefined));
      }
      setProgress(null);
    } else if (await onSend(chat.id, body)) setText("");
    setBusy(false);
    // Ready for the next line, unless the agent moved on to something else during a long upload.
    const active = document.activeElement;
    if (active === document.body || reply.current?.form.contains(active)) reply.current?.focus();
  }

  function onKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form.requestSubmit(); }
  }

  return <section ref={section} className="support-thread" aria-label={`Conversation ${chat.id}`}>
    <header className="support-thread-head">
      <h2 ref={headingRef} tabIndex={-1}>{chatWho(chat)} <span className="support-meta">Conversation {chat.id}</span></h2>
      <span className={`support-status support-status--${open ? "open" : "closed"}`}>{open ? "Active" : "Closed"}</span>
      {open && !confirmClose && <Button ref={closeButton} variant="secondary" onClick={() => askToClose(true, keepButton)}>Close conversation</Button>}
      {open && confirmClose && <span className="support-confirm" role="group" aria-label="Confirm closing">
        <span>Close for everyone?</span>
        <Button onClick={async () => askToClose(false, await onClose(chat.id) ? headingRef : closeButton)}>Yes, close</Button>
        <Button ref={keepButton} variant="secondary" onClick={() => askToClose(false, closeButton)}>Keep open</Button>
      </span>}
    </header>

    {thread.state === "loading" && <LoadingState label="Loading messages…" />}
    {thread.state === "error" && <ErrorState error={{ status: 503 }} onRetry={() => { headingRef.current?.focus(); onReload(); }} message="The messages could not be loaded." />}
    {thread.state === "ready" && thread.messages.length === 0 && <p className="support-empty">No messages yet. Say hello.</p>}
    <ol className="support-messages" ref={log} role="log" aria-live="polite" aria-label="Messages" tabIndex={0}>
      {thread.messages.map(message => <li key={message.id} className={`support-message support-message--${message.sender === "Agent" ? "mine" : "theirs"}`}>
        <span className="support-message-meta">{senderLabel(message.sender)} · {formatDateTime(message.sentAt)}</span>
        {message.body !== "" && <p className="support-message-body">{message.body}</p>}
        <SupportAttachments conversationId={chat.id} attachments={message.attachments} />
      </li>)}
    </ol>

    {open ? <form className="support-composer" onSubmit={submit}>
      <label htmlFor={inputId}>Reply</label>
      {/* readOnly while a message is on its way: a disabled field would drop the focus. */}
      <textarea ref={reply} id={inputId} value={text} rows={3} onChange={event => setText(event.target.value)} onKeyDown={onKeyDown}
        aria-describedby={`${inputId}-help`} aria-invalid={draftNote ? "true" : undefined} readOnly={busy} />
      <p id={`${inputId}-help`} className="support-meta">
        {draftNote ?? `Enter sends, Shift+Enter adds a line. ${text.trim().length}/${MAX_MESSAGE_LENGTH}`}
      </p>
      {file && <p className="support-chosen">{file.name} · {formatFileSize(file.size)}
        <button type="button" className="support-link-button" disabled={busy} onClick={() => setFile(null)}>Remove file</button></p>}
      {progress !== null && <progress max="1" value={progress} aria-label="Upload progress" />}
      {fileNote && <p role="alert" className="support-error">{fileNote}</p>}
      <div className="support-composer-actions">
        <input ref={fileInput} type="file" accept={ATTACHMENT_ACCEPT} onChange={chooseFile} hidden tabIndex={-1} />
        <Button variant="secondary" disabled={busy} onClick={() => fileInput.current?.click()}>Attach file</Button>
        <Button type="submit" disabled={!canSend({ text, file, open, busy })}>{busy ? (file ? "Uploading…" : "Sending…") : "Send"}</Button>
      </div>
    </form> : <p className="support-empty" role="status">This conversation is closed. You can still read it, but not reply.</p>}
  </section>;
}
