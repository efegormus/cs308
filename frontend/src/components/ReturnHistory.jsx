import { useCallback, useEffect, useState } from "react";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import { formatDateTime } from "../lib/admin-format.js";
import { formatPrice } from "../lib/product-display.js";
import { fetchMyReturns } from "../lib/return-request.js";
import { useRequest } from "../lib/useRequest.js";
import { ErrorState, LoadingState } from "./RequestStates.js";
import Button from "./ui/Button.jsx";

function Decisions() {
  const { run, status, error } = useRequest();
  useSessionExpiry(error);
  const [items, setItems] = useState([]);
  const [next, setNext] = useState(null);
  const load = useCallback(async (cursor = 0) => {
    const result = await run(({ signal }) => fetchMyReturns(cursor, { signal }));
    if (result.status === "success") {
      setItems(previous => cursor ? [...previous, ...result.data.items] : result.data.items);
      setNext(result.data.nextBeforeId);
    } else if ([401, 403].includes(result.error?.status)) {
      setItems([]);
      setNext(null);
    }
  }, [run]);

  useEffect(() => { void load(); }, [load]);

  return <>
    {items.length > 0 && <ul>
      {items.map(item => <li key={item.id}>
        <strong>{item.productName} × {item.quantity}</strong>
        <span>{item.status} · Requested {formatDateTime(item.requestedAt)}</span>
        {item.status === "Approved" && item.refundedAt
          ? <span>Refunded {formatPrice(item.refundAmount)} · {formatDateTime(item.refundedAt)}</span>
          : item.status !== "Rejected" && <span>Requested amount {formatPrice(item.refundAmount)}</span>}
        {item.reviewNote && <span>Sales team · {item.reviewNote}</span>}
      </li>)}
    </ul>}
    {status === "loading" && <LoadingState label="Loading returns…" />}
    {status === "success" && items.length === 0 && <p>No returns requested yet.</p>}
    <ErrorState error={error} onRetry={() => load(next ?? 0)} />
    {status === "success" && next !== null &&
      <Button variant="secondary" onClick={() => load(next)}>Load older returns</Button>}
  </>;
}

// Reopening the panel fetches current decisions, including those made in another session.
export default function ReturnHistory({ version }) {
  const [open, setOpen] = useState(false);
  return <details className="return-history" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Return history</summary>
    {open && <Decisions key={version} />}
  </details>;
}
