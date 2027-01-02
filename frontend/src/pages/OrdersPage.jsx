import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import ReturnHistory from "../components/ReturnHistory.jsx";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import { EmptyState, ErrorState, SkeletonState } from "../components/RequestStates.js";
import { OrderStatusBadge, OrderStepper } from "../components/OrderStatus.js";
import { paymentNote } from "../lib/order-status.js";
import "../styles/order-status.css";
import Button from "../components/ui/Button.jsx";
import Input from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { ToastRegion, useToasts } from "../components/ui/Toast.jsx";
import { loginHref } from "../lib/auth-utils.js";
import { cancelErrorMessage, cancelOrder, canCancelOrder } from "../lib/cancel-order.js";
import { fetchOrderHistory } from "../lib/order-history-api.js";
import { formatPrice } from "../lib/product-display.js";
import { MAX_REASON_LENGTH, requestReturn, returnableItems, returnErrorMessage, returnNotes, validateReturn } from "../lib/return-request.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/request-states.css";
import "../styles/orders.css";
import { formatDateTime, formatDay } from "../lib/admin-format.js";

const date = value => value ? formatDateTime(value) : "Unknown";
const shortDate = value => formatDay(value);

// The Cancel button of a paid order that is still Processing (SCRUM-158). It asks first; the server decides again.
function CancelOrder({ order, onDone }) {
  const { csrfToken, refreshCsrf } = useAuth();
  const request = useRequest();
  useSessionExpiry(request.error);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const locked = useRef(false);
  if (!canCancelOrder(order)) return null;
  const busy = request.status === "loading";

  async function confirm() {
    if (locked.current) return;
    locked.current = true; setMessage("");
    const result = await request.run(async ({ signal }) => cancelOrder(order.orderId, await csrfToken(), { signal }));
    if (result.status === "success") {
      setOpen(false);
      onDone("Your order was cancelled.", "success", true);
    } else if (result.status === "error") {
      const status = result.error?.status;
      if (status === 400) await refreshCsrf();
      if (status === 409 || status === 404) { setOpen(false); onDone(cancelErrorMessage(result.error), "error", true); }
      else setMessage(cancelErrorMessage(result.error));
    }
    locked.current = false;
  }

  return <>
    <Button variant="secondary" className="order-cancel" aria-label={`Cancel order placed ${date(order.purchasedAt)}`} onClick={() => { setMessage(""); setOpen(true); }}>
      Cancel order
    </Button>
    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} title="Cancel this order?"
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Keep order</Button>
        <Button disabled={busy} onClick={confirm}>{busy ? "Cancelling…" : "Yes, cancel order"}</Button>
      </>}>
      <p>The items go back to stock and your payment is refunded. This cannot be undone.</p>
      {message && <p role="alert" className="order-cancel-error">{message}</p>}
    </Modal>
  </>;
}

// "Request a return" of a delivered order (SCRUM-89). Offered only while the 30-day window is open and some delivered
// units are not in a request yet. The refund is the price paid; the sales manager approves it.
function RequestReturn({ order, onDone }) {
  const { csrfToken, refreshCsrf } = useAuth();
  const request = useRequest();
  useSessionExpiry(request.error);
  const items = returnableItems(order);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ productId: 0, quantity: 1, reason: "" });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const locked = useRef(false);
  if (items.length === 0) return null;
  const busy = request.status === "loading";
  const chosen = items.find(item => item.productId === form.productId);

  function start() {
    setForm({ productId: items[0].productId, quantity: 1, reason: "" });
    setErrors({}); setMessage(""); setOpen(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (locked.current) return;
    const problems = validateReturn(form, items);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    locked.current = true; setMessage("");
    const result = await request.run(async ({ signal }) => requestReturn(order.orderId, form, await csrfToken(), { signal }));
    if (result.status === "success") {
      setOpen(false);
      onDone(`Return requested for ${result.data.quantity} × ${result.data.productName}. You will get an email when it is decided.`, "success", true);
    } else if (result.status === "error") {
      const status = result.error?.status;
      if (status === 400) await refreshCsrf();
      if (status === 409 || status === 404) { setOpen(false); onDone(returnErrorMessage(result.error), "error", true); }
      else setMessage(returnErrorMessage(result.error));
    }
    locked.current = false;
  }

  return <>
    <Button variant="secondary" className="order-return" aria-label={`Request a return for order placed ${date(order.purchasedAt)}`} onClick={start}>
      Request a return
    </Button>
    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} title="Request a return"
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Close</Button>
        <Button type="submit" form={`return-${order.orderId}`} disabled={busy}>{busy ? "Sending…" : "Request return"}</Button>
      </>}>
      <form id={`return-${order.orderId}`} className="order-return-form" noValidate onSubmit={submit}>
        <Input select label="Product" value={form.productId} error={errors.productId} disabled={busy}
          onChange={event => setForm({ ...form, productId: Number(event.target.value), quantity: 1 })}>
          {items.map(item => <option key={item.productId} value={item.productId}>{item.name} ({formatPrice(item.unitPrice)} each)</option>)}
        </Input>
        <Input type="number" label="Quantity" min={1} max={chosen?.returnable ?? 1} step={1} value={Number.isNaN(form.quantity) ? "" : form.quantity}
          error={errors.quantity} disabled={busy} hint={chosen && `Up to ${chosen.returnable}.`}
          onChange={event => setForm({ ...form, quantity: Number.parseInt(event.target.value, 10) })} />
        <Input multiline label="Reason (optional)" maxLength={MAX_REASON_LENGTH} value={form.reason} error={errors.reason}
          disabled={busy} onChange={event => setForm({ ...form, reason: event.target.value })} />
        {chosen && Number.isSafeInteger(form.quantity) && form.quantity > 0 && <p className="order-return-refund">
          Refund after approval: <strong>{formatPrice(chosen.unitPrice * form.quantity)}</strong> (the price you paid).
        </p>}
        <p className="order-card-meta">Returns are possible until {shortDate(order.returnDeadline)}. Send the product back; the
          sales manager refunds you once it arrives.</p>
        {message && <p role="alert" className="order-cancel-error">{message}</p>}
      </form>
    </Modal>
  </>;
}

// One order of the history (SCRUM-180): the head with the status, the dates, the three steps, then a bar with the items and
// total on the left and every action on the right (details, invoice, cancel, return); the review links follow under the bar.
function OrderCard({ order, onDone }) {
  return (
    <li className="order-card">
      <div className="order-card-head">
        <h2>Order</h2>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="order-card-meta">Placed {date(order.purchasedAt)}{order.deliveredAt && ` · Delivered ${date(order.deliveredAt)}`}{paymentNote(order.paymentStatus) && ` · ${paymentNote(order.paymentStatus)}`}</p>
      <OrderStepper status={order.status} />
      <div className="order-card-bar">
        <p className="order-card-total">
          {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · <strong>{formatPrice(order.total)}</strong>
        </p>
        <div className="order-card-actions">
          <Link to={`/order-confirmation?orderId=${order.orderId}`}>View details</Link>
          {order.invoiceUrl ? <a href={order.invoiceUrl}>Download invoice (PDF)</a> : <span className="order-card-pending">Invoice is being prepared</span>}
          <CancelOrder order={order} onDone={onDone} />
          <RequestReturn order={order} onDone={onDone} />
        </div>
      </div>
      {returnNotes(order).length > 0 && <ul className="order-return-notes" aria-label="Returns">
        {returnNotes(order).map(note => <li key={note.key}>{note.text}</li>)}
      </ul>}
      {order.status === "Delivered" && order.reviewItems?.length > 0 && <ul className="order-review-links">
        {order.reviewItems.map(item => <li key={item.productId}>
          <Link to={`/product?id=${item.productId}#reviews`}>{item.canRate || item.canComment ? "Rate / Comment" : "View your review"}: {item.name}</Link>
        </li>)}
      </ul>}
    </li>
  );
}

function OrderHistory() {
  const location = useLocation();
  const read = useRequest();
  useSessionExpiry(read.error);
  const [orders, setOrders] = useState([]);
  const [next, setNext] = useState(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const busy = useRef(false);
  const lastCursor = useRef(null);
  const toasts = useToasts();

  // beforeId null loads the first (newest) page and replaces the list; a number appends the next older page.
  const load = useCallback(async (beforeId = null) => {
    if (busy.current) return;
    busy.current = true;
    lastCursor.current = beforeId;
    const result = await read.run(({ signal }) => fetchOrderHistory(beforeId, { signal }));
    if (result.status === "success") {
      setOrders(previous => beforeId === null ? result.data.orders
        : [...new Map([...previous, ...result.data.orders].map(order => [order.orderId, order])).values()]);
      setNext(result.data.nextBeforeId);
      setLoaded(true);
    } else if (result.status === "error" && [401, 403].includes(result.error.status)) {
      // The session ended: stop showing private orders.
      setOrders([]); setNext(null); setLoaded(false);
    }
    busy.current = false;
  }, [read.run]);
  useEffect(() => { void load(); return () => { read.cancel(); busy.current = false; }; }, [load, read.cancel]);

  // After a cancellation or a return request the list is read again, so every card shows what the server says now.
  const cancelled = useCallback((message, tone, reload) => {
    toasts.show(message, { tone });
    if (reload) {
      setHistoryVersion(version => version + 1);
      void load();
    }
  }, [toasts.show, load]);

  const loading = read.status === "loading";
  return (
    <>
      <ToastRegion toasts={toasts.items} onDismiss={toasts.dismiss} />
      {loading && orders.length === 0 && <SkeletonState label="Loading your orders…" />}
      <ErrorState error={read.error} onRetry={() => load(lastCursor.current)} />
      {read.error?.status === 401 && <p><Link to={loginHref(location)}>Log in again</Link></p>}
      {loaded && orders.length === 0 && (
        <EmptyState title="No orders yet" action={<Link to="/products">Browse products</Link>}>
          When you place an order it shows up here.
        </EmptyState>
      )}
      {orders.length > 0 && <ReturnHistory version={historyVersion} />}
      {orders.length > 0 && <ul className="order-list" aria-busy={loading}>{orders.map(order => <OrderCard key={order.orderId} order={order} onDone={cancelled} />)}</ul>}
      {next !== null && (
        <button id="more-orders" className="ui-button" type="button" disabled={loading} onClick={() => load(next)}>
          {loading ? "Loading…" : "Load older orders"}
        </button>
      )}
    </>
  );
}

// The customer's order history (SCRUM-76), opened as /orders.
export default function OrdersPage() {
  return (
    <div className="route-page catalog-page purchase-page orders-page">
      <title>My orders | Siesta</title>
      <main id="main-content" className="purchase-layout">
        <h1>My orders</h1>
        <p className="intro">Follow your orders from processing to delivery.</p>
        <PurchaseAccess role="Customer" heading="h2">{account => <OrderHistory key={account.id} />}</PurchaseAccess>
      </main>
    </div>
  );
}
