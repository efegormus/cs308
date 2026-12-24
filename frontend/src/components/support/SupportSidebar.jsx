// Left column of the agent workspace (SCRUM-229): the waiting queue with Claim, and the agent's own chats.
import { formatDateTime } from "../../lib/admin-format.js";
import { chatWho } from "../../lib/support-chat.js";
import { ErrorState, LoadingState } from "../RequestStates.js";
import Button from "../ui/Button.jsx";

// No count for a list that was never loaded: "0" would read as "nobody is waiting".
const count = list => (list.state === "ready" || list.chats.length > 0) && <span className="support-count">{list.chats.length}</span>;
const when = value => (value ? formatDateTime(value) : "");

export default function SupportSidebar({ headingRef, connected, queue, assigned, selectedId, unread, claimingId, onClaim, onSelect, onReloadQueue }) {
  return <aside className="support-sidebar" aria-label="Conversations">
    <section aria-labelledby="support-queue-title">
      <h2 id="support-queue-title" ref={headingRef} tabIndex={-1}>Waiting {count(queue)}</h2>
      {queue.state === "loading" && <LoadingState label="Loading the queue…" />}
      {/* Without a connection the banner's Reconnect is the only thing that helps, so there is no second retry here. */}
      {queue.state === "error" && !connected && queue.chats.length === 0 && <p className="support-empty">The queue appears after you reconnect.</p>}
      {queue.state === "error" && connected && <ErrorState error={{ status: 503 }} onRetry={onReloadQueue} message="The queue could not be loaded." />}
      {queue.state === "ready" && queue.chats.length === 0 && <p className="support-empty">No one is waiting.</p>}
      <ul className="support-list" aria-live="polite">
        {queue.chats.map(chat => <li key={chat.id} className="support-row">
          <div>
            <strong>Conversation {chat.id}</strong>
            <span className="support-meta">Waiting since {when(chat.createdAt)}</span>
          </div>
          {/* aria-disabled, not disabled: the button keeps the focus when the claim fails. */}
          <Button variant="secondary" aria-disabled={claimingId === chat.id ? "true" : undefined} onClick={() => onClaim(chat.id)}
            aria-label={`Claim conversation ${chat.id}`}>{claimingId === chat.id ? "Claiming…" : "Claim"}</Button>
        </li>)}
      </ul>
    </section>
    <section aria-labelledby="support-mine-title">
      <h2 id="support-mine-title">My chats {count(assigned)}</h2>
      {assigned.state === "loading" && <LoadingState label="Loading your chats…" />}
      {assigned.state === "error" && !connected && assigned.chats.length === 0 && <p className="support-empty">Your chats appear after you reconnect.</p>}
      {assigned.state === "error" && connected && <p role="alert" className="support-empty">Your chats could not be loaded.</p>}
      {assigned.state === "ready" && assigned.chats.length === 0 && <p className="support-empty">You have no chats yet.</p>}
      <ul className="support-list">
        {assigned.chats.map(chat => <li key={chat.id}>
          <button type="button" className="support-chat-button" aria-current={chat.id === selectedId ? "true" : undefined}
            onClick={() => onSelect(chat.id)}>
            <span><strong>{chatWho(chat)}</strong>
              <span className="support-meta">Conversation {chat.id} · {chat.status === "Closed" ? "Closed" : "Active"}</span></span>
            {unread.has(chat.id) && <span className="support-unread" role="img" aria-label="New messages" />}
          </button>
        </li>)}
      </ul>
    </section>
  </aside>;
}
