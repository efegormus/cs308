import { formatDay, formatTime } from "../../lib/admin-format.js";
import { formatPrice } from "../../lib/product-display.js";
import { FileTextIcon } from "./icons.jsx";
import InvoiceActions from "./InvoiceActions.jsx";

// One invoice in a list (SCRUM-172): a document icon, the invoice number in a monospace font, the order and the time
// under it, and the exact total on the right. The Overview's list adds the day (`withDay`); the Invoices screen
// groups rows under a day header, so it shows the time only. Times are the manager's own time zone.
// With `actions` (the Invoices screen, SCRUM-86) the row also names the customer and offers Open, Print and PDF.
export default function InvoiceRow({ invoice, withDay = false, actions = false, onError, onDone }) {
  const when = withDay ? `${formatDay(invoice.issuedAt)}, ${formatTime(invoice.issuedAt)}` : formatTime(invoice.issuedAt);
  return <li className="admin-invoice">
    <span className="admin-icon-box admin-icon-box--sm"><FileTextIcon size={18} /></span>
    <span className="admin-invoice-text">
      <span className="admin-invoice-no">{invoice.invoiceNumber}</span>
      {invoice.customerName && <span className="admin-invoice-customer">{invoice.customerName}</span>}
      <span className="admin-invoice-meta">Order #{invoice.orderId} · <time dateTime={invoice.issuedAt}>{when}</time></span>
    </span>
    <span className="admin-invoice-total">{formatPrice(invoice.total)}</span>
    {actions && <InvoiceActions invoice={invoice} onError={onError} onDone={onDone} />}
  </li>;
}
