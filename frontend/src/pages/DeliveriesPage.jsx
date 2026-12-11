import { Link, useLocation } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import { ErrorState, LoadingState } from "../components/RequestStates.js";
import Button from "../components/ui/Button.jsx";
import { loginHref } from "../lib/auth-utils.js";
import { fetchDeliveries, transitionDelivery } from "../lib/purchase-api.js";
import { formatPrice } from "../lib/product-display.js";
import { deliveryAddress } from "../lib/product-workload.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/request-states.css";
import { formatDateTime } from "../lib/admin-format.js";
import { DELIVERY_CHANGED, isDeliveryConflict } from "../lib/product-workload.js";

const date = value => value ? formatDateTime(value) : "Unknown";
function DeliveryCard({ delivery, busy, onTransition }) {
  return <section className="purchase-card" aria-labelledby={`delivery-${delivery.id}`}>
    <h2 id={`delivery-${delivery.id}`}>Delivery #{delivery.id} · Order #{delivery.orderId}</h2>
    <p><strong>{delivery.customerName?.trim() || "Customer"}</strong> · Customer ID: #{delivery.customerId}</p>
    <p>{delivery.status} · Payment: {delivery.paymentStatus}</p>
    <p className="snapshot-address">{deliveryAddress(delivery.address)}</p>
    <p>Created: {date(delivery.createdAt)}{delivery.deliveredAt && ` · Delivered: ${date(delivery.deliveredAt)}`}</p>
    <ul className="purchase-lines">{delivery.items.map(item => <li key={item.productId}>
      Product #{item.productId} · {item.name} · Quantity {item.quantity} · {formatPrice(item.total)}
    </li>)}</ul>
    <p className="purchase-total">Original total: {formatPrice(delivery.total)}</p>
    {(delivery.canShip || delivery.canDeliver)
      ? <Button disabled={busy} onClick={() => onTransition(delivery, delivery.canShip ? "InTransit" : "Delivered")}>
        {delivery.canShip ? "Mark in transit" : "Mark delivered"}
      </Button>
      : ["Processing", "InTransit"].includes(delivery.status)
        && <p>This delivery needs payment or shipment reconciliation before it can continue.</p>}
  </section>;
}
function Deliveries() {
  const { csrfToken } = useAuth();
  const location = useLocation();
  const read = useRequest();
  const mutation = useRequest();
  useSessionExpiry(read.error, mutation.error);
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const busy = useRef(false);
  const lastCursor = useRef(0);
  const load = useCallback(async (afterId = 0) => {
    if (busy.current) return;
    busy.current = true;
    lastCursor.current = afterId;
    mutation.reset();
    const result = await read.run(({ signal }) => fetchDeliveries(afterId, { signal }));
    if (result.status === "success") {
      setItems(previous => afterId === 0 ? result.data.items
        : [...new Map([...previous, ...result.data.items].map(item => [item.id, item])).values()]);
      setCursor(result.data.nextAfterId);
      setLoaded(true);
    } else if (result.status === "error" && [401, 403].includes(result.error.status)) {
      setItems([]); setLoaded(false);
    }
    busy.current = false;
  }, [read.run, mutation.reset]);
  useEffect(() => { void load(); return () => { read.cancel(); busy.current = false; }; }, [load, read.cancel]);

  async function transition(delivery, status) {
    if (busy.current) return;
    busy.current = true;
    setNotice("");
    const result = await mutation.run(async ({ signal }) =>
      transitionDelivery(delivery, status, await csrfToken(), { signal }));
    if (result.status === "success") {
      setItems(previous => previous.map(item => item.id === delivery.id ? result.data : item));
      setNotice(`Delivery #${delivery.id} updated.`);
    } else if (result.status === "error" && [401, 403].includes(result.error.status)) {
      setItems([]); setLoaded(false);
    }
    // Lost responses/stale versions require a GET refresh. Never retry a transition automatically.
    busy.current = false;
    // SCRUM-222: a stale delivery (409) is refreshed at once and explained; the step itself is not sent again.
    if (result.status === "error" && isDeliveryConflict(result.error)) {
      await load(0);
      setNotice(DELIVERY_CHANGED);
    }
  }
  const disabled = read.status === "loading" || mutation.status === "loading";
  return <>
    {read.status === "loading" && <LoadingState label="Loading deliveries…" />}
    <ErrorState error={read.error} onRetry={() => load(lastCursor.current)} />
    <ErrorState error={mutation.error} />
    {(read.error?.status === 401 || mutation.error?.status === 401) && <p><Link to={loginHref(location)}>Log in again</Link></p>}
    {notice && <p role="status">{notice}</p>}
    <Button id="retry" variant="secondary" disabled={disabled} onClick={() => load()}>Refresh deliveries</Button>
    {loaded && items.length === 0 && <p role="status">No deliveries yet.</p>}
    <div id="deliveries">{items.map(item => <DeliveryCard key={item.id} delivery={item} busy={disabled || read.status === "error" || mutation.status === "error"} onTransition={transition} />)}</div>
    {cursor !== null && <Button id="more" variant="secondary" disabled={disabled} onClick={() => load(cursor)}>Load more deliveries</Button>}
  </>;
}
export default function DeliveriesPage() {
  return <div className="route-page catalog-page purchase-page">
    <title>Deliveries | Siesta</title>
    <main id="main-content" className="purchase-layout">
      <h1>Deliveries</h1>
      <p className="intro">Manage confirmed orders using their original purchase details.</p>
      <PurchaseAccess role="ProductManager">{account => <Deliveries key={account.id} />}</PurchaseAccess>
    </main>
  </div>;
}
