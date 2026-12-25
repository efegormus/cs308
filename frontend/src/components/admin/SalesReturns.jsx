// The sales manager's Returns section (SCRUM-90) at /manage/returns: the queue of return requests with Approve and
// Reject. Approving confirms the product is back, puts the units in stock and refunds the price the customer paid
// (discount included); rejecting frees the units again. The customer gets a notification and an email either way.
// SCRUM-239: Approve first opens a dialog with the customer, product, quantity and the exact paid refund, and asks the
// manager to tick that the product is physically back. Cancel sends nothing; a failed approval is never resent on its own.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../../auth/useSessionExpiry.js";
import { formatDay, formatMoney, formatRate } from "../../lib/admin-format.js";
import { approvalFailure, approvalSummary, canConfirmApproval } from "../../lib/return-approval.js";
import { MAX_REASON_LENGTH } from "../../lib/return-request.js";
import { approveReturn, decisionErrorMessage, fetchReturns, rejectReturn, RETURN_FILTERS } from "../../lib/sales-returns-api.js";
import { useRequest } from "../../lib/useRequest.js";
import { ErrorState } from "../RequestStates.js";
import Button from "../ui/Button.jsx";
import Input from "../ui/Input.jsx";
import Modal from "../ui/Modal.jsx";
import Table from "../ui/Table.js";

const day = value => value ? formatDay(value) : "—";
const STATUS_LABELS = { Requested: "Waiting", Received: "Received", Approved: "Refunded", Rejected: "Rejected" };

export default function SalesReturns() {
  const { csrfToken, refreshCsrf } = useAuth();
  const read = useRequest(); const mutation = useRequest(); useSessionExpiry(read.error, mutation.error);
  const [filter, setFilter] = useState("Requested");
  const [items, setItems] = useState(null); const [cursor, setCursor] = useState(null);
  const [notice, setNotice] = useState(""); const [message, setMessage] = useState("");
  const [rejecting, setRejecting] = useState(null); const [note, setNote] = useState("");
  const [approving, setApproving] = useState(null); const [received, setReceived] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async (beforeId = 0) => {
    const result = await read.run(({ signal }) => fetchReturns({ status: filter, beforeId, signal }));
    if (result.status === "success") {
      setItems(previous => beforeId === 0 || !previous ? result.data.items : [...previous, ...result.data.items]);
      setCursor(result.data.nextBeforeId);
    } else if ([401, 403].includes(result.error?.status)) setItems([]);
  }, [read.run, filter]);
  useEffect(() => { void load(); return () => read.cancel(); }, [load, read.cancel]);

  async function decide(row, approve, rejectNote = "") {
    if (busy.current) return;
    busy.current = true; setNotice(""); setMessage("");
    const result = await mutation.run(async ({ signal }) => approve
      ? approveReturn(row.id, await csrfToken(), { signal })
      : rejectReturn(row.id, rejectNote, await csrfToken(), { signal }));
    if (result.status === "success") {
      const done = result.data;
      setRejecting(null); setApproving(null);
      setNotice(approve
        ? `Return #${row.id} approved: ${done.stockRestored} back in stock, ${formatMoney(done.refunded)} refunded to ${row.customerName}.`
        : `Return #${row.id} rejected. ${row.customerName} was told by email.`);
      setItems(previous => filter === "Requested" ? previous.filter(item => item.id !== row.id)
        : previous.map(item => item.id === row.id ? done.request : item));
    } else if (result.status === "error" && approve) {
      const next = approvalFailure(result.error?.status);
      if (next.refreshCsrf) await refreshCsrf();
      setMessage(decisionErrorMessage(result.error));
      if (next.close) setApproving(null);
      if (next.reload) void load();
    } else if (result.status === "error") {
      const status = result.error?.status;
      if (status === 400) await refreshCsrf();
      setMessage(decisionErrorMessage(result.error));
      if (status === 404 || status === 409) { setRejecting(null); void load(); }
    }
    busy.current = false;
  }

  const pending = mutation.status === "loading";
  const summary = approving ? approvalSummary(approving) : null;
  const disabled = read.status === "loading" || mutation.status === "loading";
  const columns = [
    { key: "id", header: "Return", rowHeader: true, render: row => `#${row.id}` },
    { key: "customerName", header: "Customer", render: row => <>{row.customerName}<br /><small>Order #{row.orderId}</small></> },
    { key: "productName", header: "Product", render: row => <>{row.quantity} × {row.productName}
      {row.reason && <><br /><small>“{row.reason}”</small></>}</> },
    { key: "refundAmount", header: "Refund", align: "end", render: row => <>{formatMoney(row.refundAmount)}
      <br /><small>{formatMoney(row.unitPrice)} paid each{row.discountRate ? `, ${formatRate(row.discountRate)} off` : ""}</small></> },
    { key: "dates", header: "Dates", render: row => <>Bought {day(row.purchasedAt)}<br /><small>Asked {day(row.requestedAt)}</small></> },
    { key: "status", header: "Status", render: row => <>{STATUS_LABELS[row.status] ?? row.status}
      {row.reviewNote && <><br /><small>{row.reviewNote}</small></>}</> },
    { key: "actions", header: "Decision", render: row => row.status === "Requested" || row.status === "Received"
      ? <div className="admin-return-actions">
        <Button disabled={disabled} aria-label={`Approve return #${row.id}`} onClick={() => { setReceived(false); setNotice(""); setMessage(""); setApproving(row); }}>Approve</Button>
        <Button variant="secondary" disabled={disabled} aria-label={`Reject return #${row.id}`}
          onClick={() => { setNote(""); setMessage(""); setRejecting(row); }}>Reject</Button>
      </div> : day(row.reviewedAt) }
  ];

  return <>
    <header className="admin-section-head">
      <h1 tabIndex={-1}>Returns</h1>
      <p className="admin-lead">Approve a return once the product is back: it goes back in stock and the customer gets the
        price they paid. Customers can ask within 30 days of the purchase.</p>
    </header>
    <div className="admin-return-filters" role="group" aria-label="Show">
      {RETURN_FILTERS.map(option => <Button key={option.id || "all"} variant={filter === option.id ? "primary" : "secondary"}
        aria-pressed={filter === option.id} disabled={disabled} onClick={() => { setNotice(""); setMessage(""); setFilter(option.id); }}>
        {option.label}
      </Button>)}
    </div>
    <ErrorState error={read.error} onRetry={() => load()} retrying={read.status === "loading"} />
    {notice && <p role="status">{notice}</p>}
    {message && !rejecting && !approving && <p role="alert" className="order-cancel-error">{message}</p>}
    <Table caption={filter === "Requested" ? "Returns waiting for a decision, newest first" : "All returns, newest first"}
      columns={columns} rows={items ?? []} loading={read.status === "loading" && !items} failed={!!read.error}
      loadingLabel="Loading returns…" emptyText={filter === "Requested" ? "No return is waiting for a decision." : "No returns yet."} />
    {cursor !== null && items && <Button className="admin-more" disabled={disabled} onClick={() => load(cursor)}>Load more returns</Button>}
    <Modal open={rejecting !== null} onClose={() => { if (mutation.status !== "loading") setRejecting(null); }}
      title={rejecting ? `Reject return #${rejecting.id}?` : "Reject return"}
      footer={<>
        <Button variant="secondary" disabled={mutation.status === "loading"} onClick={() => setRejecting(null)}>Keep waiting</Button>
        <Button disabled={mutation.status === "loading"} onClick={() => decide(rejecting, false, note)}>
          {mutation.status === "loading" ? "Rejecting…" : "Reject return"}</Button>
      </>}>
      {rejecting && <p>{rejecting.quantity} × {rejecting.productName} from {rejecting.customerName}. Nothing is refunded and the
        customer can ask again while the 30-day period is open.</p>}
      <Input multiline label="Note for the customer (optional)" maxLength={MAX_REASON_LENGTH} value={note}
        onChange={event => setNote(event.target.value)} />
      {message && rejecting && <p role="alert" className="order-cancel-error">{message}</p>}
    </Modal>
    <Modal open={approving !== null} onClose={() => { if (!pending) setApproving(null); }}
      title={summary?.title ?? "Approve return"}
      footer={<>
        <Button variant="secondary" disabled={pending} onClick={() => setApproving(null)}>Cancel</Button>
        <Button disabled={!canConfirmApproval({ received, pending })}
          onClick={() => decide(approving, true)}>{pending ? "Approving…" : "Approve and refund"}</Button>
      </>}>
      {summary && <>
        <dl className="admin-return-summary">
          <dt>Customer</dt><dd>{summary.customer}</dd>
          <dt>Product</dt><dd>{summary.product}</dd>
          <dt>Refund</dt><dd><strong>{summary.refund}</strong><br /><small>{summary.refundBasis}</small></dd>
        </dl>
        <p>Approving puts {approving.quantity === 1 ? "the unit" : `the ${approving.quantity} units`} back in stock and refunds
          the amount above to the customer&apos;s original payment once. The customer is told by email.</p>
        <label className="admin-return-received">
          <input type="checkbox" className="admin-check" checked={received} disabled={pending}
            onChange={event => setReceived(event.target.checked)} />
          <span>I confirm the returned product has been physically received.</span>
        </label>
      </>}
      {message && approving && <p role="alert" className="order-cancel-error">{message}</p>}
    </Modal>
  </>;
}
