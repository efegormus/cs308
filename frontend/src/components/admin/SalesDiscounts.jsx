import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../../auth/useSessionExpiry.js";
import { formatDay, formatRate, formatShortDay, plural } from "../../lib/admin-format.js";
import { cancelDialogText, discountSummary, discountTiming, replaceDiscount, splitDiscounts } from "../../lib/discount-cards.js";
import { cancelDiscount, fetchDiscounts } from "../../lib/sales-pricing-api.js";
import { pricingFailureMessage } from "../../lib/sales-pricing.js";
import { useRequest } from "../../lib/useRequest.js";
import { ErrorState } from "../RequestStates.js";
import Button from "../ui/Button.jsx";
import Modal from "../ui/Modal.jsx";
import Table from "../ui/Table.js";
import { ToastRegion, useToasts } from "../ui/Toast.jsx";
import { BoxIcon, ClockIcon, PercentIcon } from "./icons.jsx";

const WRITE_TIMEOUT_MS = 15000;
const merge = (previous, next) => [...new Map([...(previous ?? []), ...next].map(item => [item.id, item])).values()];
const STATUS_TEXT = { Active: "Active", Scheduled: "Scheduled", Expired: "Expired", Cancelled: "Cancelled" };

function StatusBadge({ status }) {
  return <span className={`admin-status admin-status--${status.toLowerCase()}`}>{STATUS_TEXT[status] ?? status}</span>;
}

// One running or scheduled discount as a card: status, name, the rate, a start → end bar with today marked, the time
// left (or until it starts), the number of products and Cancel.
function DiscountCard({ discount, now, onCancel }) {
  const timing = discountTiming(discount, now);
  const from = formatShortDay(discount.startsAt);
  const to = formatShortDay(discount.endsAt);
  return <li className="admin-discount-card">
    <StatusBadge status={discount.status} />
    <h3 className="admin-discount-card-name">{discount.name}</h3>
    <p className="admin-discount-card-rate"><span aria-hidden="true">−{formatRate(discount.rate)}</span>
      <span className="admin-sr">{formatRate(discount.rate)} off</span></p>
    <div className="admin-discount-bar" aria-hidden="true">
      <span className="admin-discount-bar-fill" style={{ width: `${timing.progress}%` }} />
      {timing.marker && <span className="admin-discount-bar-now" style={{ left: `${timing.progress}%` }} />}
    </div>
    <p className="admin-discount-card-dates">
      <time dateTime={discount.startsAt}>{from}</time><span aria-hidden="true"> → </span><span className="admin-sr"> to </span>
      <time dateTime={discount.endsAt}>{to}</time>
    </p>
    <p className="admin-discount-card-meta"><ClockIcon size={16} />{timing.label}</p>
    <p className="admin-discount-card-meta"><BoxIcon size={16} />{plural(discount.productIds.length, "product")}</p>
    <Button variant="secondary" className="admin-discount-card-cancel" aria-label={`Cancel ${discount.name}`}
      onClick={() => onCancel(discount)}>Cancel</Button>
  </li>;
}

const historyColumns = [
  { key: "name", header: "Discount", rowHeader: true },
  { key: "rate", header: "Rate", align: "end", render: row => formatRate(row.rate) },
  { key: "status", header: "Status", render: row => <StatusBadge status={row.status} /> },
  { key: "period", header: "Period", render: row => <>
    <time className="admin-nowrap" dateTime={row.startsAt}>{formatDay(row.startsAt)}</time> – <time className="admin-nowrap" dateTime={row.endsAt}>{formatDay(row.endsAt)}</time>
  </> },
  { key: "products", header: "Products", align: "end", render: row => row.productIds.length }
];

// The sales manager's Discounts screen (SCRUM-172; API: docs/sales-pricing-api.md). Running and scheduled discounts
// are cards, running ones ending soonest first; expired and cancelled ones are the history table, newest first, with
// older pages on request. A discount is created on Pricing, where its products are picked. Cancel asks first; the card
// moves to the history only after the server answered, and the request is never retried by itself.
export default function SalesDiscounts() {
  const { csrfToken } = useAuth();
  const read = useRequest();
  const [expired, setExpired] = useState(null);
  useSessionExpiry(read.error, expired);
  const toasts = useToasts();

  const [discounts, setDiscounts] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [focusHistory, setFocusHistory] = useState(false);
  const historyHeading = useRef(null);

  const load = useCallback(async (beforeId = 0) => {
    const result = await read.run(({ signal }) => fetchDiscounts({ beforeId, signal }));
    if (result.status !== "success") return;
    setDiscounts(previous => beforeId === 0 || !previous ? result.data.discounts : merge(previous, result.data.discounts));
    setCursor(result.data.nextBeforeId);
  }, [read.run]);

  useEffect(() => { void load(); return () => read.cancel(); }, [load, read.cancel]);

  // The cancelled card is gone, so focus goes to the history it moved to, not to the top of the page.
  useEffect(() => {
    if (!focusHistory) return;
    historyHeading.current?.focus();
    setFocusHistory(false);
  }, [focusHistory]);

  const { live, history } = useMemo(() => splitDiscounts(discounts ?? []), [discounts]);
  const now = new Date();

  function askCancel(discount) {
    setCancelError("");
    setConfirming(discount);
  }

  async function confirmCancel() {
    const discount = confirming;
    if (!discount || cancelling) return;
    setCancelling(true);
    setCancelError("");
    try {
      const token = await csrfToken();
      const updated = await cancelDiscount(discount.id, token, { signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) });
      setDiscounts(previous => replaceDiscount(previous ?? [], updated));
      setConfirming(null);
      setFocusHistory(true);
      toasts.show(`Discount cancelled: ${updated.name}`, { tone: "success" });
    } catch (error) {
      if (error?.status === 401) setExpired(error);
      if (error?.status === 404) {
        setConfirming(null);
        toasts.show(pricingFailureMessage(error), { tone: "error" });
        void load();
      } else {
        setCancelError(pricingFailureMessage(error));
      }
    } finally {
      setCancelling(false);
    }
  }

  const loading = read.status === "loading";
  const dialog = confirming ? cancelDialogText(confirming) : null;
  return <>
    <header className="admin-section-head admin-overview-head">
      <div>
        <h1 tabIndex={-1}>Discounts</h1>
        <p className="admin-lead">{discounts ? discountSummary(discounts) : "Running, scheduled and past discounts."}</p>
      </div>
      {/* With nothing running, the empty card below carries the same link, so the header leaves it out. */}
      {!(discounts && live.length === 0) && <Link className="ui-button" to="/manage/pricing">Create discount</Link>}
    </header>
    <ErrorState error={read.error} onRetry={() => load(0)} retrying={loading} />
    {loading && !discounts && <Table columns={historyColumns} loading loadingLabel="Loading discounts…" skeletonRows={3} />}

    {discounts && <section className="admin-discounts-live" aria-labelledby="discounts-live">
      <h2 id="discounts-live" className="admin-discounts-title">Running and scheduled</h2>
      {live.length === 0
        ? <div className="admin-card admin-discounts-empty" role="status">
          <span className="admin-icon-box"><PercentIcon /></span>
          <p className="admin-discounts-empty-title">No discount is running</p>
          <p>Pick products on Pricing to start one.</p>
          <Link className="ui-button" to="/manage/pricing">Create discount</Link>
        </div>
        : <ul className="admin-discount-cards">
          {live.map(discount => <DiscountCard key={discount.id} discount={discount} now={now} onCancel={askCancel} />)}
        </ul>}
    </section>}

    {discounts && (history.length > 0 || cursor !== null) && <section className="admin-discounts-history" aria-labelledby="discounts-history">
      <h2 id="discounts-history" ref={historyHeading} tabIndex={-1} className="admin-discounts-title">History</h2>
      <Table columns={historyColumns} rows={history} caption="Expired and cancelled discounts, newest first"
        emptyText="No past discount in the loaded pages." />
      {cursor !== null && <Button variant="secondary" className="admin-more" disabled={loading} onClick={() => load(cursor)}>
        {loading ? "Loading…" : "Load older discounts"}
      </Button>}
    </section>}

    <Modal open={confirming !== null} onClose={() => { if (!cancelling) setConfirming(null); }} title={dialog?.title ?? ""}
      footer={<>
        <Button variant="secondary" disabled={cancelling} onClick={() => setConfirming(null)}>Keep discount</Button>
        <Button className="admin-button-danger" disabled={cancelling} onClick={confirmCancel}>
          {cancelling ? "Cancelling…" : "Cancel discount"}
        </Button>
      </>}>
      {dialog && <p>{dialog.body}</p>}
      {cancelError && <p role="alert" className="admin-dialog-error">{cancelError}</p>}
    </Modal>
    <ToastRegion toasts={toasts.items} onDismiss={toasts.dismiss} />
  </>;
}
