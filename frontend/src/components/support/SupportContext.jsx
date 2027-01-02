// The customer's context beside the chat (SCRUM-237): profile, cart, recent orders with delivery status and wishlist,
// from CustomerContext. A guest has no account data, and the page says so instead of showing empty lists. The parent keys
// this component by conversation id and drops the data on a change, so one customer's data never shows for another.
import { formatMoney } from "../../lib/admin-format.js";
import { ErrorState, LoadingState } from "../RequestStates.js";

function Section({ title, empty, items }) {
  return <section className="support-context-section">
    <h3>{title}</h3>
    {items.length === 0 ? <p className="support-empty">{empty}</p> : <ul className="support-context-list">{items}</ul>}
  </section>;
}

export default function SupportContext({ context, onRetry }) {
  return <aside className="support-context" aria-label="Customer context" aria-live="polite">
    <h2>Customer</h2>
    {context.state === "idle" && <p className="support-empty">Open a conversation to see the customer.</p>}
    {context.state === "loading" && <LoadingState label="Loading the customer…" />}
    {context.state === "error" && <ErrorState error={{ status: 503 }} onRetry={onRetry} message="The customer details could not be loaded." />}
    {context.state === "ready" && context.data.guest && <p className="support-empty">Guest: no account, cart or order history.</p>}
    {context.state === "ready" && !context.data.guest && <>
      <button type="button" className="support-link-button" onClick={onRetry}>Refresh details</button>
      {context.data.profile
        ? <dl className="support-profile">
          <div><dt>Name</dt><dd>{context.data.profile.name ?? "—"}</dd></div>
          <div><dt>Email</dt><dd>{context.data.profile.email ?? "—"}</dd></div>
        </dl>
        : <p className="support-empty">Name and email are not provided by the server yet.</p>}
      <Section title="Cart" empty="The cart is empty."
        items={context.data.cart.map(item => <li key={item.productId}>{item.quantity} × {item.name}</li>)} />
      <Section title="Recent orders" empty="No orders yet."
        items={context.data.orders.map(order => <li key={order.id}>
          <strong>Order {order.id}</strong> · {order.deliveryStatus ?? order.status}{order.total !== null && <> · {formatMoney(order.total)}</>}
        </li>)} />
      <Section title="Wishlist" empty="The wishlist is empty."
        items={context.data.wishlist.map(item => <li key={item.productId}>{item.name}</li>)} />
    </>}
  </aside>;
}
