// The support agent workspace at /support (SCRUM-229 queue, claim, assigned chats and live text; SCRUM-237 customer
// context and files). The role check and the loading and login-redirect states come from PurchaseAccess; the SignalR
// connection and its state live in useSupportWorkspace, so this file only lays the columns out.
import { useEffect, useRef, useState } from "react";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import SupportContext from "../components/support/SupportContext.jsx";
import SupportSidebar from "../components/support/SupportSidebar.jsx";
import SupportThread from "../components/support/SupportThread.jsx";
import Button from "../components/ui/Button.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSupportWorkspace } from "../hooks/useSupportWorkspace.js";
import "../styles/support.css";

function Workspace() {
  const { expireSession } = useAuth();
  const workspace = useSupportWorkspace({ onSessionLost: expireSession });
  const [claimingId, setClaimingId] = useState(null);
  const [failedClaims, setFailedClaims] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const queueHeading = useRef(null);
  const threadHeading = useRef(null);
  const chat = workspace.assigned.chats.find(item => item.id === workspace.selectedId) ?? null;

  async function claim(id) {
    if (claimingId !== null) return;
    setClaimingId(id);
    if (!await workspace.claim(id)) setFailedClaims(count => count + 1);
    setClaimingId(null);
  }

  // A claim lost to another agent removes the row and its focused button; the focus then goes to the queue's heading.
  useEffect(() => {
    if (failedClaims > 0 && document.activeElement === document.body) queueHeading.current?.focus();
  }, [failedClaims]);

  async function reconnect() {
    if (retrying) return;
    setRetrying(true);
    // The Reconnect button goes away on success, so the focus moves to the open chat or to the queue.
    if (await workspace.reconnect()) (threadHeading.current ?? queueHeading.current)?.focus();
    setRetrying(false);
  }

  return <>
    {(workspace.connection !== "connected" || retrying) && <p className="support-banner" role="status">
      {["connecting", "connected"].includes(workspace.connection) && "Connecting to support chat…"}
      {workspace.connection === "reconnecting" && "Connection lost. Reconnecting… New chats and messages will appear when it is back."}
      {workspace.connection === "closed" && "No connection to support chat. New chats and messages will not arrive until you reconnect."}
      {(workspace.connection === "closed" || retrying) &&
        <Button variant="secondary" aria-disabled={retrying ? "true" : undefined} onClick={reconnect}>Reconnect</Button>}
    </p>}
    {workspace.notice && <p className="support-banner support-banner--error" role="alert">
      {workspace.notice} <button type="button" className="support-link-button" onClick={workspace.dismissNotice}>Dismiss</button></p>}
    <div className="support-layout">
      <SupportSidebar headingRef={queueHeading} connected={workspace.connection === "connected"} queue={workspace.queue} assigned={workspace.assigned} selectedId={workspace.selectedId} unread={workspace.unread}
        claimingId={claimingId} onClaim={claim} onSelect={workspace.select} onReloadQueue={workspace.reloadQueue} />
      <div className="support-main">
        {chat ? <SupportThread key={chat.id} chat={chat} thread={workspace.thread} headingRef={threadHeading} onSend={workspace.send}
          onAddMessage={workspace.addMessage} onClose={workspace.close} onSessionLost={expireSession}
          onReload={() => workspace.select(chat.id)} />
          : <p className="support-empty support-placeholder">Claim a waiting conversation or pick one of yours to start.</p>}
      </div>
      <SupportContext key={workspace.selectedId ?? "none"} context={workspace.context}
        onRetry={() => workspace.reloadContext(workspace.selectedId)} />
    </div>
  </>;
}

export default function SupportPage() {
  return <div className="route-page catalog-page purchase-page support-page">
    <title>Support | Siesta</title>
    <main id="main-content" className="purchase-layout">
      <h1 className="support-title">Support</h1>
      <PurchaseAccess role="SupportAgent" heading="h2">{() => <Workspace />}</PurchaseAccess>
    </main>
  </div>;
}
