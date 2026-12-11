import { useCallback, useEffect } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import { CheckoutSteps } from "../components/CheckoutSteps.js";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import PurchaseLines from "../components/PurchaseLines.jsx";
import InvoicePanel from "../components/InvoicePanel.jsx";
import { ErrorState, LoadingState } from "../components/RequestStates.js";
import { loginHref } from "../lib/auth-utils.js";
import { isJustPlaced } from "../lib/order-placed.js";
import { fetchReceipt } from "../lib/purchase-api.js";
import { formatPrice } from "../lib/product-display.js";
import { useRequest } from "../lib/useRequest.js";
import { parseProductId } from "../lib/product-detail.js";
import "../styles/request-states.css";
import "../styles/checkout-steps.css";
import { formatDateTime } from "../lib/admin-format.js";

const date = value => value ? formatDateTime(value) : "Unknown";
function Receipt({ orderId }) {
  const { status, data, error, run, cancel } = useRequest();
  const location = useLocation();
  useSessionExpiry(error);
  const load = useCallback(() => run(({ signal }) => fetchReceipt(orderId, { signal })), [orderId, run]);
  useEffect(() => { void load(); return cancel; }, [load, cancel]);
  return <>
    {(status === "idle" || status === "loading") && <LoadingState label="Loading order…" />}
    <ErrorState error={error} onRetry={load} />
    {error?.status === 401 && <p><Link to={loginHref(location)}>Log in again</Link></p>}
    {data?.paymentStatus === "Confirmed" && isJustPlaced(location.state) && <p className="order-placed" role="status">
      <span className="order-placed-icon" aria-hidden="true">✓</span>
      <span><strong>Thank you, your order is placed.</strong> Your payment is confirmed.</span>
    </p>}
    {data && <section id="receipt" className="purchase-card" aria-label="Purchase receipt">
      <p id="order-status">{data.status} · Payment: {data.paymentStatus} · {date(data.purchasedAt)}</p>
      <p id="order-address" className="snapshot-address">{data.name} · {data.address}</p>
      <PurchaseLines items={data.items} />
      <p className="purchase-total">Total: <span id="total">{formatPrice(data.total)}</span></p>
      {data.invoiceStatus === "Ready"
        ? <div className="invoice-actions">
          <a className="ui-button ui-button--secondary" href={`/api/customer/orders/${data.orderId}/invoice?inline=true`} target="_blank" rel="noopener">View invoice<span className="visually-hidden"> (opens in a new tab)</span></a>
          <a id="invoice" href={`/api/customer/orders/${data.orderId}/invoice`}>Download PDF</a>
        </div>
        : <p id="invoice-pending" className="invoice-pending" role="status">Your invoice is being prepared. Refresh to check its availability. Your payment is already confirmed and will not be charged again.</p>}
    </section>}
    {data?.invoiceStatus === "Ready" && <InvoicePanel key={orderId} orderId={orderId} />}
    {data && <div className="order-next">
      <Link className="ui-button" to="/products">Continue shopping</Link>
      <Link className="ui-button ui-button--secondary" to="/orders">View my orders</Link>
      <button id="retry" className="ui-button ui-button--secondary" type="button" disabled={status === "loading"} onClick={load}>Refresh order</button>
    </div>}
  </>;
}
export default function OrderConfirmationPage() {
  const [params] = useSearchParams();
  const raw = params.get("orderId");
  const id = parseProductId(raw);
  return <div className="route-page catalog-page purchase-page">
    <title>Order confirmation | Siesta</title>
    <main id="main-content" className="purchase-layout">
      <CheckoutSteps current="confirmation" />
      <h1 id="order-heading">Order details</h1>
      <PurchaseAccess role="Customer">{account => id
        ? <Receipt key={`${account.id}:${id}`} orderId={id} />
        : <p role="alert">Enter a valid order ID.</p>}
      </PurchaseAccess>
    </main>
  </div>;
}
