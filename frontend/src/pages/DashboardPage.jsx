import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import { EmptyState, ErrorState, LoadingState, SkeletonState } from "../components/RequestStates.js";
import { fetchCustomerProfile } from "../lib/customer-profile-api.js";
import { fetchOrderHistory } from "../lib/order-history-api.js";
import { OrderStatusBadge } from "../components/OrderStatus.js";
import { OrderStatusSummary } from "../components/OrderStatusSummary.js";
import "../styles/order-status.css";
import { formatPrice } from "../lib/product-display.js";
import { recentOrders } from "../lib/recent-orders.js";
import { roleLinks } from "../lib/role-routes.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/request-states.css";
import "../styles/role-home.css";
import { formatDay } from "../lib/admin-format.js";

const date = value => value ? formatDay(value) : "Unknown";

// Loads one private resource when the page opens. A 401 ends the session (useSessionExpiry); every other error
// is shown in its own section with a "Try again" button, so one failing request does not hide the other section.
function useSection(fetcher) {
  const read = useRequest();
  const [data, setData] = useState(null);
  useSessionExpiry(read.error);
  const load = useCallback(async () => {
    const result = await read.run(({ signal }) => fetcher({ signal }));
    if (result.status === "success") setData(result.data);
  }, [read.run, fetcher]);
  useEffect(() => { void load(); return () => read.cancel(); }, [load, read.cancel]);
  return { data, error: read.error, loading: read.status === "loading", retry: load };
}

const loadOrders = ({ signal }) => fetchOrderHistory(null, { signal });

function RecentOrders({ section: { data, error, loading, retry } }) {
  const orders = data ? recentOrders(data.orders) : null;
  return (
    <section className="dash-section" aria-labelledby="recent-orders-title">
      <div className="dash-section-head">
        <h2 id="recent-orders-title">Recent orders</h2>
        <Link to="/orders">View all orders</Link>
      </div>
      {loading && !orders && <SkeletonState label="Loading your orders…" />}
      <ErrorState error={error} onRetry={retry} retrying={loading} />
      {orders && orders.length === 0 && (
        <EmptyState title="No orders yet" action={<Link to="/products">Browse products</Link>}>
          When you place an order it shows up here.
        </EmptyState>
      )}
      {orders && orders.length > 0 && (
        <ul className="dash-orders" aria-busy={loading}>
          {orders.map(order => <li key={order.orderId} className="dash-order">
            <div className="dash-order-head">
              <strong>Order #{order.orderId}</strong>
              <OrderStatusBadge status={order.status} />
            </div>
            <p>{date(order.purchasedAt)} · {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {formatPrice(order.total)}</p>
            <Link to={`/order-confirmation?orderId=${order.orderId}`}>View details</Link>
          </li>)}
        </ul>
      )}
    </section>
  );
}

function ProfileSummary() {
  const { data, error, loading, retry } = useSection(fetchCustomerProfile);
  return (
    <section className="dash-section" aria-labelledby="profile-title">
      <div className="dash-section-head">
        <h2 id="profile-title">Your details</h2>
        <Link to="/profile">Edit details</Link>
      </div>
      {loading && !data && <LoadingState label="Loading your details…" />}
      <ErrorState error={error} onRetry={retry} retrying={loading} />
      {data && (
        <dl className="dash-profile">
          <div><dt>Name</dt><dd>{data.name}</dd></div>
          <div><dt>Email</dt><dd>{data.email}</dd></div>
          <div><dt>Tax ID</dt><dd>{data.taxId}</dd></div>
          <div><dt>Home address</dt><dd>{data.homeAddress}</dd></div>
        </dl>
      )}
    </section>
  );
}

// The order history is read once; the status summary above the columns and the recent orders share it.
function DashboardBody() {
  const orders = useSection(loadOrders);
  return <>
    {orders.data && orders.data.orders.length > 0 && <OrderStatusSummary orders={orders.data.orders} hasMore={orders.data.nextBeforeId !== null} />}
    <div className="dash-columns">
      <RecentOrders section={orders} />
      <ProfileSummary />
    </div>
  </>;
}

// The customer's account page (SCRUM-125), opened as /dashboard from the profile icon in the header.
export default function DashboardPage() {
  return <div className="route-page catalog-page purchase-page role-home-page">
    <title>My account | Siesta</title>
    <main id="main-content" className="purchase-layout">
      <PurchaseAccess role="Customer">{account => <>
        <header className="role-home-head">
          <p className="role-home-badge">Customer</p>
          <h1 id="welcome">Welcome, {account.name}</h1>
          <p className="role-home-sub">My account · {account.email}</p>
        </header>
        <DashboardBody key={account.id} />
        <h2 id="shortcuts-title" className="dash-heading">Shortcuts</h2>
        <nav aria-labelledby="shortcuts-title">
          <ul className="role-home-grid">
            {roleLinks(account.role).map(([to, label, text]) => <li key={to}>
              <Link className="role-home-card" to={to}>
                <span className="role-home-card-title">{label}</span>
                <span className="role-home-card-text">{text}</span>
              </Link>
            </li>)}
          </ul>
        </nav>
      </>}</PurchaseAccess>
    </main>
  </div>;
}
