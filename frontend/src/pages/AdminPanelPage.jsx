import { OrderStatusBadge } from "../components/OrderStatus.js";
import { DELIVERY_CHANGED, deliveryPreview, deliveryAction, deliveryAddress, isDeliveryConflict } from "../lib/product-workload.js";
import "../styles/order-status.css";
import "../styles/product-operations.css";
// The admin panel for product and sales managers (SCRUM-124) at /manage and /manage/<section>. It replaces the small
// landing page of SCRUM-130. Data comes from the existing APIs only (docs/api-contract-dashboards.md and the
// deliveries API); the Reviews section uses the moderation API (SCRUM-141, docs/reviews.md).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import AdminShell from "../components/admin/AdminShell.jsx";
import CatalogManagement from "../components/admin/CatalogManagement.jsx";
import DeliveryInvoiceActions from "../components/admin/DeliveryInvoiceActions.jsx";
import { CoinIcon, PercentIcon, RotateCcwIcon, TrendUpIcon, WalletIcon } from "../components/admin/icons.jsx";
import InvoiceRow from "../components/admin/InvoiceRow.jsx";
import KpiCard from "../components/admin/KpiCard.jsx";
import ProfitChart from "../components/admin/ProfitChart.jsx";
import ReviewApprovalRow from "../components/admin/ReviewApprovalRow.jsx";
import SalesDiscounts from "../components/admin/SalesDiscounts.jsx";
import SalesPricing from "../components/admin/SalesPricing.jsx";
import SalesReturns from "../components/admin/SalesReturns.jsx";
import StockManagement from "../components/admin/StockManagement.jsx";
import NoAccess from "../components/NoAccess.jsx";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import { ErrorState } from "../components/RequestStates.js";
import Button from "../components/ui/Button.jsx";
import Input from "../components/ui/Input.jsx";
import Table from "../components/ui/Table.js";
import { fetchProductManagementDashboard, fetchSalesDashboard } from "../lib/admin-api.js";
import { formatDateTime, formatDay, formatMoney, formatRate, plural } from "../lib/admin-format.js";
import { resolveSection, sectionOwner } from "../lib/admin-menu.js";
import { CONFLICT_ERROR, failureOutcome } from "../lib/approval-row.js";
import { decideComment, fetchComments } from "../lib/moderation-api.js";
import { fetchDeliveries, transitionDelivery } from "../lib/purchase-api.js";
import { formatPrice } from "../lib/product-display.js";
import { discountTiming } from "../lib/discount-cards.js";
import { groupInvoicesByDay, invoiceSummary } from "../lib/invoice-groups.js";
import { calendarDay, defaultInvoiceDays, fetchInvoiceList, invoiceRange, isListOfRange, parsePage } from "../lib/invoice-list.js";
import { fetchProfitReport, hasTrend } from "../lib/profit-report.js";
import { DEFAULT_DAYS, OVERVIEW_PERIODS, overviewPeriod, overviewRange, percentChange, periodLabel, utcCalendarDay } from "../lib/sales-overview.js";
import { useRequest } from "../lib/useRequest.js";
import "../components/ui/Table.css";
import "../styles/request-states.css";
import "../styles/admin.css";

const dateTime = value => value ? formatDateTime(value) : "—";
const day = value => formatDay(value);

/** A decision's loading state is bounded like every request (useRequest's 15s): after it the buttons come back. */
const DECISION_TIMEOUT_MS = 15000;

// Loads one resource when the section opens; a 401 ends the session. Without a fetcher (null) nothing is requested.
function useResource(fetcher) {
  const read = useRequest();
  const [data, setData] = useState(null);
  useSessionExpiry(read.error);
  const load = useCallback(async () => {
    if (!fetcher) { read.cancel(); return; }
    const result = await read.run(({ signal }) => fetcher({ signal }));
    if (result.status === "success") setData(result.data);
  }, [read.run, read.cancel, fetcher]);
  useEffect(() => { void load(); return () => read.cancel(); }, [load, read.cancel]);
  return { data, setData, error: read.error, loading: read.status === "loading", retry: load };
}

function SectionHead({ title, children }) {
  return <header className="admin-section-head">
    <h1 tabIndex={-1}>{title}</h1>
    {children && <p className="admin-lead">{children}</p>}
  </header>;
}

const capped = (list, cap) => list.length >= cap ? `The first ${cap} are shown.` : undefined;

// ---- Product manager --------------------------------------------------------------------------------------------

const lowStockColumns = [
  { key: "name", header: "Product", rowHeader: true },
  { key: "sku", header: "SKU" },
  { key: "stockQuantity", header: "In stock", align: "end" }
];
const pendingColumns = [
  { key: "id", header: "Delivery", rowHeader: true, render: row => `#${row.id}` },
  { key: "orderId", header: "Order", render: row => `#${row.orderId}` },
  { key: "status", header: "Status", render: row => <OrderStatusBadge status={row.status} /> },
  { key: "createdAt", header: "Created", render: row => dateTime(row.createdAt) }
];
const reviewColumns = [
  { key: "productName", header: "Product", rowHeader: true },
  { key: "body", header: "Review", render: row => row.body.length > 120 ? `${row.body.slice(0, 120)}…` : row.body },
  { key: "createdAt", header: "Written", render: row => day(row.createdAt) }
];

function ProductOverview({ dashboard }) {
  const { data, error, loading, retry } = dashboard;
  const preview = deliveryPreview(data?.pendingDeliveries);
  return <>
    <SectionHead title="Overview">Stock, deliveries and reviews that need you.</SectionHead>
    <ErrorState error={error} onRetry={retry} retrying={loading} />
    {data && <div className="admin-kpis">
      <KpiCard index={0} label="Low-stock products" value={data.lowStockProducts.length} hint={capped(data.lowStockProducts, 20)} />
      <KpiCard index={1} label="Pending deliveries" value={data.pendingDeliveries.length} hint={capped(data.pendingDeliveries, 20)} />
      <KpiCard index={2} label="Reviews to approve" value={data.commentsWaitingForApproval.length} hint={capped(data.commentsWaitingForApproval, 10)} />
    </div>}
    {data && <nav className="product-actions" aria-label="Product management actions">
      <Link to="/manage/deliveries"><strong>Manage deliveries</strong><span>In this preview: {preview.processing} processing · {preview.inTransit} in transit</span></Link>
      <Link to="/manage/reviews"><strong>Review comments</strong><span>Approve or reject customer comments</span></Link>
      <Link to="/manage/stock"><strong>Update stock</strong><span>Check shortages and reconcile inventory</span></Link>
      <Link to="/manage/catalog"><strong>Manage catalog</strong><span>Maintain products and categories</span></Link>
    </nav>}
    <div className="admin-panels">
      <section aria-labelledby="pm-low-stock">
        <div className="admin-panel-head"><h2 id="pm-low-stock">Low stock</h2><Link to="/manage/low-stock">See all</Link></div>
        <Table columns={lowStockColumns} rows={data?.lowStockProducts.slice(0, 5) ?? []} loading={loading && !data} failed={!!error}
          loadingLabel="Loading low-stock products…" emptyText="No product is low on stock." caption="Lowest stock first" />
      </section>
      <section aria-labelledby="pm-pending">
        <div className="admin-panel-head"><h2 id="pm-pending">Pending deliveries</h2><Link to="/manage/deliveries">See all</Link></div>
        <Table columns={pendingColumns} rows={data?.pendingDeliveries.slice(0, 5) ?? []} loading={loading && !data} failed={!!error}
          loadingLabel="Loading pending deliveries…" emptyText="No delivery is waiting." caption="Processing and in transit, newest first" />
      </section>
      <section aria-labelledby="pm-reviews">
        <div className="admin-panel-head"><h2 id="pm-reviews">Reviews to approve</h2><Link to="/manage/reviews">Open reviews</Link></div>
        <Table columns={reviewColumns} rows={data?.commentsWaitingForApproval.slice(0, 5) ?? []} loading={loading && !data} failed={!!error}
          loadingLabel="Loading reviews…" emptyText="No review is waiting for approval." caption="Oldest first" />
      </section>
    </div>
  </>;
}

const deliveryColumns = [
  { key: "id", header: "Delivery", rowHeader: true, render: row => <div className="product-delivery-id"><strong>#{row.id}</strong><small>Order #{row.orderId}</small></div> },
  { key: "customerName", header: "Customer", render: row => <div className="product-delivery-customer">
    <strong>{row.customerName?.trim() || "Customer"}</strong><small>Customer ID: #{row.customerId}</small>
  </div> },
  { key: "items", header: "Products", render: row => <ul className="admin-cell-list">{row.items.map(item =>
    <li key={item.productId}>#{item.productId} {item.name} × {item.quantity}</li>)}</ul> },
  { key: "total", header: "Total", align: "end", render: row => formatPrice(row.total) },
  { key: "address", header: "Address", render: row => deliveryAddress(row.address) },
  { key: "status", header: "Status", render: row => <div className="product-delivery-status"><OrderStatusBadge status={row.status} />
    <small>{row.deliveredAt ? `Delivered ${dateTime(row.deliveredAt)}` : "Awaiting completion"}</small></div> }
];

function DeliveriesSection() {
  const { csrfToken, refreshCsrf } = useAuth();
  const read = useRequest(); const mutation = useRequest();
  // SCRUM-232: an invoice that cannot be opened is explained on its row; it never changes a delivery. A 401 ends the session.
  const [invoice, setInvoice] = useState(null);
  useSessionExpiry(read.error, mutation.error, invoice?.error);
  const [items, setItems] = useState(null); const [cursor, setCursor] = useState(null);
  const [notice, setNotice] = useState(""); const [activeId, setActiveId] = useState(null);
  const busy = useRef(false);
  const load = useCallback(async (afterId = 0) => {
    mutation.reset();
    const result = await read.run(({ signal }) => fetchDeliveries(afterId, { signal }));
    if (result.status !== "success") {
      if ([401,403].includes(result.error?.status)) setItems(null);
      return;
    }
    setItems(previous => afterId === 0 || !previous ? result.data.items
      : [...new Map([...previous, ...result.data.items].map(item => [item.id, item])).values()]);
    setCursor(result.data.nextAfterId);
  }, [read.run, mutation.reset]);
  useEffect(() => { void load(); return () => read.cancel(); }, [load, read.cancel]);
  async function advance(delivery) {
    const action = deliveryAction(delivery);
    if (busy.current || !action) return;
    busy.current = true; setActiveId(delivery.id); setNotice("");
    try {
      const result = await mutation.run(async ({ signal }) => transitionDelivery(delivery, action.status, await csrfToken(), { signal }));
      if (result.status === "success") {
        setItems(previous => previous?.map(item => item.id === delivery.id ? result.data : item));
        setNotice(`Delivery #${delivery.id} updated.`);
      } else if ([401,403].includes(result.error?.status)) setItems(null);
      else if (result.error?.status === 400) await refreshCsrf();
      else if (isDeliveryConflict(result.error)) {
        // SCRUM-222: show the delivery as it is now instead of a generic conflict; the step is not sent again.
        await load(0);
        setNotice(DELIVERY_CHANGED);
      }
    } finally { busy.current = false; setActiveId(null); }
  }
  const loading = read.status === "loading";
  const disabled = loading || mutation.status === "loading" || !!mutation.error || !!read.error;
  // SCRUM-232: the invoice buttons sit under the next step, so every action of a row stays visible at 1280px.
  const columns = [...deliveryColumns, { key: "action", header: "Actions", render: row => {
    const action = deliveryAction(row);
    return <div className="product-delivery-actions">
      {action ? <Button variant="secondary" disabled={disabled} onClick={() => advance(row)}>
        {activeId === row.id ? "Updating…" : action.label}</Button> : <span className="product-complete">{row.status === "Delivered" ? "Complete" : "No action available"}</span>}
      <DeliveryInvoiceActions delivery={row} onDone={message => setInvoice({ message })}
        onError={(error, message) => setInvoice({ error, message })} />
    </div>;
  } }];
  return <>
    <SectionHead title="Deliveries">Review addresses and items, then advance each confirmed delivery.</SectionHead>
    <ErrorState error={read.error} onRetry={() => load(0)} retrying={loading} />
    <ErrorState error={mutation.error} onRetry={() => load(0)} retrying={loading} />
    {notice && <p role="status" className="product-operation-notice">{notice}</p>}
    {invoice && !invoice.error && <p role="status" className="product-invoice-status">{invoice.message}</p>}
    <div className="product-table-tools"><p>Original purchase details · advance confirmed deliveries · view or download each invoice</p>
      <Button variant="secondary" disabled={loading || mutation.status === "loading"} onClick={() => load(0)}>Refresh deliveries</Button></div>
    <Table columns={columns} rows={items ?? []} loading={loading && !items} failed={!!read.error} caption="Deliveries"
      loadingLabel="Loading deliveries…" emptyText="No deliveries yet." />
    {cursor !== null && items && <Button className="admin-more" disabled={disabled} onClick={() => load(cursor)}>Load more deliveries</Button>}
  </>;
}

function ReviewsSection({ dashboard }) {
  const { setData: setDashboard, retry: refreshDashboard } = dashboard;
  const { csrfToken } = useAuth();
  const read = useRequest();
  const [expired, setExpired] = useState(null);
  useSessionExpiry(read.error, expired);
  const [reviews, setReviews] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [notice, setNotice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const list = useRef(null);
  const loading = read.status === "loading";

  // Pending comments, oldest first, 20 a page. "Load more" adds the next page; rows are merged by ID, so none shows twice.
  const load = useCallback(async (afterId = 0) => {
    const result = await read.run(({ signal }) => fetchComments({ afterId, signal }));
    if (result.status !== "success") return;
    setReviews(previous => afterId === 0 || !previous ? result.data.comments
      : [...new Map([...previous, ...result.data.comments].map(review => [review.id, review])).values()]);
    setCursor(result.data.nextAfterId);
  }, [read.run]);
  useEffect(() => { void load(); return () => read.cancel(); }, [load, read.cancel]);

  // The Overview's "Reviews to approve" card and panel come from the dashboard: drop a decided comment from it at once,
  // then reload it, so the count also takes in comments beyond the dashboard's first ten.
  const settled = useCallback(id => {
    setDashboard(previous => previous && ({
      ...previous, commentsWaitingForApproval: previous.commentsWaitingForApproval.filter(review => review.id !== id)
    }));
    void refreshDashboard();
  }, [setDashboard, refreshDashboard]);

  // The row changes only after this resolves, that is after the server's 200. It is never retried automatically.
  const decide = useCallback(async (review, decision) => {
    setNotice("");
    setAnnouncement("");
    const token = await csrfToken();
    await decideComment(review.id, decision, token, { signal: AbortSignal.timeout(DECISION_TIMEOUT_MS) });
  }, [csrfToken]);

  const decided = useCallback((review, decision) => {
    setAnnouncement(`Review ${decision === "Reject" ? "rejected" : "approved"}: ${review.productName}`);
    settled(review.id);
  }, [settled]);

  const failed = useCallback((review, error) => {
    const outcome = failureOutcome(error);
    if (outcome === "expired") setExpired(error);
    if (outcome === "gone") {
      setAnnouncement(`This review no longer exists and was removed from the list: ${review.productName}`);
      settled(review.id);
    }
    if (outcome === "conflict") {
      // Another manager decided first. Say so and show the current queue; the decision is not sent again.
      setNotice(CONFLICT_ERROR);
      settled(review.id);
      void load(0);
    }
  }, [settled, load]);

  const removed = useCallback(id => {
    const rows = [...(list.current?.querySelectorAll(".admin-review") ?? [])];
    const index = rows.findIndex(element => element.dataset.id === String(id));
    setReviews(previous => previous && previous.filter(review => review.id !== id));
    // The removed row held the focus; hand it to the next row's button, or to the heading when the list is empty.
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const rest = list.current?.querySelectorAll(".admin-accept") ?? [];
      (rest[Math.min(Math.max(index, 0), rest.length - 1)] ?? document.querySelector(".admin-section h1"))?.focus();
    });
  }, []);

  return <>
    <SectionHead title="Reviews">
      Reviews wait here, oldest first, until a product manager approves or rejects them. Approved reviews appear on the
      product page; rejected ones stay private.
    </SectionHead>
    <ErrorState error={read.error} onRetry={() => load(0)} retrying={loading} />
    {notice && <div className="request-state request-state--error admin-review-notice" role="alert"><p>{notice}</p></div>}
    <div className="admin-reviews" aria-live="polite">
      {/* SCRUM-222: the decision is shown on screen too (it was for screen readers only), until the next decision. */}
      {announcement && <p className="product-operation-notice">{announcement}</p>}
      {loading && !reviews && <Table columns={reviewColumns} loading loadingLabel="Loading reviews…" />}
      {reviews && reviews.length === 0 && cursor === null &&
        <p className="admin-empty" role="status">No review is waiting for approval.</p>}
      {reviews?.length > 0 && <ul ref={list} className="admin-review-list">
        {reviews.map(review => <ReviewApprovalRow key={review.id} review={review} onDecide={decide}
          onDecided={decided} onFailed={failed} onRemoved={removed} />)}
      </ul>}
    </div>
    {cursor !== null && reviews && <Button className="admin-more" disabled={loading} onClick={() => load(cursor)}>Load more reviews</Button>}
  </>;
}

function LowStockSection({ dashboard }) {
  const { data, error, loading, retry } = dashboard;
  return <>
    <SectionHead title="Low stock">Active products with 5 or fewer in stock, lowest first.</SectionHead>
    <ErrorState error={error} onRetry={retry} retrying={loading} />
    <Table columns={lowStockColumns} rows={data?.lowStockProducts ?? []} loading={loading && !data} failed={!!error} caption="Low-stock products"
      loadingLabel="Loading low-stock products…" emptyText="No product is low on stock." />
  </>;
}

// ---- Sales manager ----------------------------------------------------------------------------------------------

const OVERVIEW_ICONS = { gross: <TrendUpIcon />, refunds: <RotateCcwIcon />, net: <WalletIcon />, profit: <CoinIcon /> };

// The sales manager's Overview (SCRUM-172): period chips and two dates (SCRUM-249), four KPI cards with the change
// against the previous period of the same length, the chart, then the latest invoices and the running discounts. The
// current dashboard comes from the panel; the previous period and both profit reports are loaded here. A failed
// request for the previous period only hides the badges.
//
// Cards, chart and table show one range: an answer for other dates, left from before or after a failed request, is never
// shown under the new ones. Dates that are not valid are explained and nothing is requested. The invoices and discounts
// below do not depend on the period, so they stay.
function SalesOverview({ dashboard, period, onPeriod }) {
  const { data, error, loading, retry } = dashboard;
  const fetcher = (fetchRange, range) => range ? ({ signal }) => fetchRange({ ...range, signal }) : null;
  const previous = useResource(useMemo(() => fetcher(fetchSalesDashboard, period.previous), [period]));
  const profit = useResource(useMemo(() => fetcher(fetchProfitReport, period.current), [period]));
  const previousProfit = useResource(useMemo(() => fetcher(fetchProfitReport, period.previous), [period]));
  const answerFor = (resource, range) => range && isListOfRange(resource.data, range) ? resource.data : null;
  const totals = answerFor(dashboard, period.current);
  const totalsBefore = answerFor(previous, period.previous);
  const report = answerFor(profit, period.current);
  const reportBefore = answerFor(previousProfit, period.previous);

  const [draft, setDraft] = useState({ from: utcCalendarDay(period.first), to: utcCalendarDay(period.last) });
  const [refused, setRefused] = useState(null); // The dates of the last Show, when they were not valid.
  const wrong = refused ?? (period.error ? period : null);
  const resetDates = useCallback(() => {
    setDraft({ from: utcCalendarDay(period.first), to: utcCalendarDay(period.last) });
    setRefused(null);
  }, [period]);
  useEffect(resetDates, [resetDates]);
  const fields = useRef(null);
  const apply = event => {
    event.preventDefault();
    const checked = overviewRange(draft.from, draft.to);
    setRefused(checked.error ? checked : null);
    if (checked.error) fields.current.elements[checked.fields[0]].focus();
    else if (draft.from !== period.first || draft.to !== period.last) onPeriod(draft);
  };
  const field = name => ({
    type: "date", name, value: draft[name], invalid: !!wrong?.fields.includes(name),
    "aria-describedby": wrong ? "overview-dates-error overview-dates-note" : "overview-dates-note",
    onChange: event => { const { value } = event.target; setDraft(current => ({ ...current, [name]: value })); }
  });
  // A sparkline of one or two days with sales is a spike, so the cards draw one only from MIN_TREND_DAYS days up.
  const trendOf = key => report && hasTrend(report.days) ? report.days.map(item => item[key]) : undefined;
  const change = (now, before) => now === undefined || before === undefined ? null : percentChange(now, before);
  const days = period.days;
  const label = wrong ? null : periodLabel(period);

  return <div className="admin-overview">
    <header className="admin-section-head admin-overview-head">
      <div>
        <h1 tabIndex={-1}>Overview</h1>
        <p className="admin-lead" aria-live="polite">{label ? `${label} (UTC).` : "Choose the dates to report on."}</p>
      </div>
      <div className="admin-overview-period">
        <div className="admin-chips" role="group" aria-label="Period">
          {OVERVIEW_PERIODS.map(option => <button key={option} type="button" className="admin-chip" aria-pressed={option === period.preset}
            onClick={() => { resetDates(); onPeriod({ days: option }); }}>{option} days</button>)}
        </div>
        <form ref={fields} className="admin-overview-dates" onSubmit={apply} aria-label="Report dates" noValidate>
          <Input label="From" max={draft.to || undefined} {...field("from")} />
          <Input label="To" min={draft.from || undefined} {...field("to")} />
          <Button type="submit" variant="secondary">Show</Button>
          {wrong && <p id="overview-dates-error" className="ui-field-error" role="alert">{wrong.error}</p>}
          <p id="overview-dates-note" className="ui-field-hint">Whole UTC days, both included. Invoices uses your local days.</p>
        </form>
      </div>
    </header>
    <ErrorState error={error} onRetry={retry} retrying={loading} />
    {data && !wrong && <div className="admin-kpis">
      <KpiCard index={0} kind="money" label="Gross revenue" value={totals?.grossRevenue ?? null} icon={OVERVIEW_ICONS.gross} days={days}
        change={change(totals?.grossRevenue, totalsBefore?.grossRevenue)} />
      <KpiCard index={1} kind="money" label="Refunds" value={totals?.refunds ?? null} icon={OVERVIEW_ICONS.refunds} color="danger" days={days}
        change={change(totals?.refunds, totalsBefore?.refunds)} higherIsBad />
      <KpiCard index={2} kind="money" label="Net revenue" value={totals?.netRevenue ?? null} icon={OVERVIEW_ICONS.net} days={days} hero
        change={change(totals?.netRevenue, totalsBefore?.netRevenue)} trend={trendOf("revenue")} />
      <KpiCard index={3} kind="money" label="Profit" value={report ? report.profit : null} icon={OVERVIEW_ICONS.profit} color="ok-fg"
        days={days} change={change(report?.profit, reportBefore?.profit)} trend={trendOf("profit")} />
    </div>}
    {!wrong && <ProfitChart report={report} loading={profit.loading} error={profit.error} onRetry={profit.retry} period={label} />}
    {(data || !wrong) && <div className="admin-overview-row">
      <section className="admin-card admin-overview-panel" aria-labelledby="sm-invoices">
        <div className="admin-panel-head"><h2 id="sm-invoices">Recent invoices</h2><Link to="/manage/invoices">See all</Link></div>
        {loading && !data && <Table columns={invoiceSkeleton} loading loadingLabel="Loading invoices…" skeletonRows={3} />}
        {data && data.recentInvoices.length === 0 && <p className="admin-panel-empty" role="status">No invoices yet.</p>}
        {data?.recentInvoices.length > 0 && <ul className="admin-invoice-list" aria-label="Newest first">
          {data.recentInvoices.slice(0, 5).map(invoice => <InvoiceRow key={invoice.orderId} invoice={invoice} withDay />)}
        </ul>}
      </section>
      <section className="admin-card admin-overview-panel" aria-labelledby="sm-discounts">
        <div className="admin-panel-head"><h2 id="sm-discounts">Active discounts</h2><Link to="/manage/discounts">See all</Link></div>
        {loading && !data && <Table columns={invoiceSkeleton} loading loadingLabel="Loading discounts…" skeletonRows={2} />}
        {data && data.activeDiscounts.length === 0 && <p className="admin-panel-empty" role="status">
          No discount is running. <Link to="/manage/pricing">Pick products on Pricing</Link> to start one.
        </p>}
        {data?.activeDiscounts.length > 0 && <ul className="admin-discount-list" aria-label="Ending soonest first">
          {data.activeDiscounts.map(discount => <li key={discount.id} className="admin-discount-item">
            <span className="admin-icon-box admin-icon-box--sm admin-icon-box--ok"><PercentIcon size={18} /></span>
            <span className="admin-discount-item-text">
              <span className="admin-discount-item-name">{discount.name}</span>
              <span className="admin-discount-item-meta">{formatRate(discount.rate)} · {discountTiming({ ...discount, status: "Active" }).label}</span>
            </span>
            <span className="admin-discount-item-count">{plural(discount.productCount, "product")}</span>
          </li>)}
        </ul>}
      </section>
    </div>}
  </div>;
}

const invoiceSkeleton = [{ key: "invoice", header: "Invoice" }, { key: "total", header: "Total", align: "end" }];

// The invoices issued between two days, grouped by the manager's own calendar day (SCRUM-172, SCRUM-86). The days
// live in the URL (?from=2026-11-01&to=2026-11-30; the last 30 days when left out), so a filtered list can be refreshed
// and shared. Days that are not valid, typed or from the URL, are explained and nothing is requested or listed
// (SCRUM-260). The list comes one page at a time (?page=2, SCRUM-153); count and total come from the
// API and cover every page.
function InvoicesSection() {
  const [params, setParams] = useSearchParams();
  const fallback = useMemo(() => defaultInvoiceDays(), []);
  const days = { from: params.get("from") ?? fallback.from, to: params.get("to") ?? fallback.to };
  const page = parsePage(params.get("page"));
  const range = useMemo(() => invoiceRange(days.from, days.to), [days.from, days.to]);
  const load = useMemo(() => range.error ? null : ({ signal }) => fetchInvoiceList({ from: range.from, to: range.to, page, signal }),
    [range, page]);
  const { data: loaded, error, loading, retry } = useResource(load);
  // SCRUM-260: a PDF that cannot be opened is explained on its row; a 401 ends the session like any other request.
  const [file, setFile] = useState(null);
  useSessionExpiry(file?.error);
  const [draft, setDraft] = useState({ from: calendarDay(days.from), to: calendarDay(days.to) });
  const [refused, setRefused] = useState(null); // The dates of the last Show, when they were not valid.
  const wrong = refused ?? (range.error ? range : null);
  // A list is only shown under its own dates: not after an error and not while other dates load.
  const data = !wrong && !error && isListOfRange(loaded, range) ? loaded : null;
  useEffect(() => { setDraft({ from: calendarDay(days.from), to: calendarDay(days.to) }); setRefused(null); }, [days.from, days.to, page]);
  const fields = useRef(null);
  const groups = useMemo(() => groupInvoicesByDay(data?.invoices ?? []), [data]);

  const apply = event => {
    event.preventDefault();
    const checked = invoiceRange(draft.from, draft.to);
    setRefused(checked.error ? checked : null);
    if (checked.error) {
      fields.current.elements[checked.fields[0]].focus();
      return;
    }
    // New dates start again from page 1.
    setParams(draft.from === fallback.from && draft.to === fallback.to ? {} : { from: draft.from, to: draft.to }, { replace: true });
  };
  const goToPage = next => {
    const query = new URLSearchParams(params);
    if (next === 1) query.delete("page"); else query.set("page", String(next));
    setParams(query);
  };

  const field = name => ({
    type: "date", name, value: draft[name], invalid: !!wrong?.fields.includes(name), "aria-describedby": wrong ? "invoices-error" : undefined,
    onChange: event => { const { value } = event.target; setDraft(current => ({ ...current, [name]: value })); }
  });
  // aria-disabled, not disabled, so keyboard focus stays on the pressed button while a page loads.
  const pageButton = (label, target, off) => <Button variant="secondary" aria-disabled={loading || off || undefined}
    onClick={() => { if (!loading && !off) goToPage(target); }}>{label}</Button>;

  return <>
    <SectionHead title="Invoices">Every invoice issued between two dates, newest first.</SectionHead>
    <ErrorState error={error} onRetry={retry} retrying={loading} />
    <section className="admin-card admin-invoices" aria-label="Invoice list">
      <div className="admin-invoices-bar">
        <form ref={fields} className="admin-invoices-tools" onSubmit={apply} aria-label="Invoice dates" noValidate>
          <Input label="From" max={draft.to || undefined} {...field("from")} />
          <Input label="To" min={draft.from || undefined} {...field("to")} />
          <Button type="submit" variant="secondary">{loading ? "Loading…" : "Show"}</Button>
          {wrong && <p id="invoices-error" className="ui-field-error admin-invoices-error" role="alert">{wrong.error}</p>}
        </form>
        {data && <p id="invoices-summary" className="admin-invoices-sum" aria-live="polite">
          <b>{plural(data.count, "invoice")}</b> · <b>{formatMoney(data.total)}</b>
        </p>}
      </div>
      {loading && !data && <Table columns={invoiceSkeleton} loading loadingLabel="Loading invoices…" />}
      {data && data.count === 0 && <p className="admin-panel-empty admin-invoices-empty" role="status">
        No invoices between {formatDay(range.from)} and {formatDay(new Date(Date.parse(range.to) - 1))}.
      </p>}
      {data && data.count > 0 && groups.length === 0 && <p className="admin-panel-empty admin-invoices-empty" role="status">
        There is no page {data.page}. <button type="button" className="admin-link-button" onClick={() => goToPage(data.totalPages)}>Go to the last page</button>
      </p>}
      {groups.map(group => <section key={group.key} className="admin-invoice-day" aria-labelledby={`invoices-${group.key}`}>
        <div className="admin-invoice-day-head">
          <h2 id={`invoices-${group.key}`}>{group.label}</h2>
          <p>{plural(group.count, "invoice")} · {formatMoney(group.total)}</p>
        </div>
        <ul className="admin-invoice-list">
          {group.invoices.map(invoice => <InvoiceRow key={invoice.orderId} invoice={invoice} actions
            onDone={message => setFile({ message })} onError={error => setFile({ error })} />)}
        </ul>
      </section>)}
      <p role="status" className="ui-visually-hidden">{file?.message}</p>
      {data && data.totalPages > 1 && groups.length > 0 && <nav className="admin-invoices-pages" aria-label="Invoice pages">
        {pageButton("Previous", data.page - 1, data.page <= 1)}
        <p aria-live="polite">Page {data.page} of {data.totalPages}</p>
        {pageButton("Next", data.page + 1, data.page >= data.totalPages)}
        {pageButton("Go to the last page", data.totalPages, data.page >= data.totalPages)}
      </nav>}
    </section>
  </>;
}

// ---- Panels -----------------------------------------------------------------------------------------------------

const loadProductDashboard = ({ signal }) => fetchProductManagementDashboard({ signal });

function ProductManagerPanel({ account, section }) {
  // One dashboard request serves the overview, reviews and low-stock sections; it lives above the section switch,
  // so moving between those sections does not load it again.
  const dashboard = useResource(loadProductDashboard);
  return <AdminShell account={account} section={section}>
    {section.id === "deliveries" ? <DeliveriesSection />
      : section.id === "reviews" ? <ReviewsSection dashboard={dashboard} />
      : section.id === "low-stock" ? <LowStockSection dashboard={dashboard} />
      : section.id === "stock" ? <StockManagement />
      : section.id === "catalog" ? <CatalogManagement />
      : <ProductOverview dashboard={dashboard} />}
  </AdminShell>;
}

function SalesManagerPanel({ account, section }) {
  // The Overview's period lives in the URL: ?days=7 (the default 30 is left out) or ?from=2026-11-01&to=2026-11-30
  // (SCRUM-249). Invoices has its own ?from= and ?to=, which are local days, and loads its own list (SCRUM-86).
  const [params, setParams] = useSearchParams();
  const [days, from, to] = ["days", "from", "to"].map(name => section.id === "overview" ? params.get(name) : null);
  const period = useMemo(() => overviewPeriod({ days, from, to }), [days, from, to]);
  const load = useMemo(() => period.error ? null : ({ signal }) => fetchSalesDashboard({ ...period.current, signal }), [period]);
  const dashboard = useResource(load);
  const choosePeriod = useCallback(next => setParams(next.days === DEFAULT_DAYS ? {}
    : next.days ? { days: String(next.days) } : { from: next.from, to: next.to }, { replace: true }), [setParams]);
  return <AdminShell account={account} section={section}>
    {section.id === "invoices" ? <InvoicesSection />
      : section.id === "pricing" ? <SalesPricing />
      : section.id === "discounts" ? <SalesDiscounts />
      : section.id === "returns" ? <SalesReturns />
      : <SalesOverview dashboard={dashboard} period={period} onPeriod={choosePeriod} />}
  </AdminShell>;
}

function Panel({ account }) {
  const { section: segment } = useParams();
  const section = resolveSection(account.role, segment);
  // SCRUM-243: the other manager's section says so; an unknown section still goes back to the overview.
  const owner = section ? null : sectionOwner(segment);
  if (owner) return <NoAccess roles={[owner]} role={account.role} />;
  if (!section) return <Navigate replace to="/manage" />;
  return account.role === "SalesManager"
    ? <SalesManagerPanel account={account} section={section} />
    : <ProductManagerPanel account={account} section={section} />;
}

export default function AdminPanelPage() {
  return <div className="route-page admin-page">
    <title>Management | Siesta</title>
    <main id="main-content" className="admin-main">
      <PurchaseAccess role={["ProductManager", "SalesManager"]}>{account => <Panel key={account.id} account={account} />}</PurchaseAccess>
    </main>
  </div>;
}
