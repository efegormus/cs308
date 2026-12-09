import { formatDay, formatTime } from "../../lib/admin-format.js";
import { invoicePdfUrl } from "../../lib/invoice-list.js";
import { formatPrice } from "../../lib/product-display.js";
import { DownloadIcon, FileTextIcon } from "./icons.jsx";

// Prints a PDF from a hidden frame, so the manager gets the print dialog without leaving the list (SCRUM-86). If the
// browser does not let the frame print (some block printing a PDF viewer), the PDF opens in a new tab instead.
function printPdf(url) {
  const frame = document.createElement("iframe");
  frame.title = "Invoice to print";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.addEventListener("load", () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch {
      window.open(url, "_blank", "noopener");
    }
    // The print dialog keeps its own copy; the frame goes after a minute.
    setTimeout(() => frame.remove(), 60000);
  }, { once: true });
  frame.src = url;
  document.body.append(frame);
}

// One invoice in a list (SCRUM-172): a document icon, the invoice number in a monospace font, the order and the time
// under it, and the exact total on the right. The Overview's list adds the day (`withDay`); the Invoices screen
// groups rows under a day header, so it shows the time only. Times are the manager's own time zone.
// With `actions` (the Invoices screen, SCRUM-86) the row also names the customer and offers Open, Print and PDF.
export default function InvoiceRow({ invoice, withDay = false, actions = false }) {
  const when = withDay ? `${formatDay(invoice.issuedAt)}, ${formatTime(invoice.issuedAt)}` : formatTime(invoice.issuedAt);
  const pdf = invoicePdfUrl(invoice.orderId);
  const inline = `${pdf}?inline=true`;
  return <li className="admin-invoice">
    <span className="admin-icon-box admin-icon-box--sm"><FileTextIcon size={18} /></span>
    <span className="admin-invoice-text">
      <span className="admin-invoice-no">{invoice.invoiceNumber}</span>
      {invoice.customerName && <span className="admin-invoice-customer">{invoice.customerName}</span>}
      <span className="admin-invoice-meta">Order #{invoice.orderId} · <time dateTime={invoice.issuedAt}>{when}</time></span>
    </span>
    <span className="admin-invoice-total">{formatPrice(invoice.total)}</span>
    {actions && <span className="admin-invoice-actions">
      <a className="ui-button ui-button--secondary" href={inline} target="_blank" rel="noopener"
        aria-label={`Open invoice ${invoice.invoiceNumber}`}>Open</a>
      <button type="button" className="ui-button ui-button--secondary" onClick={() => printPdf(inline)}
        aria-label={`Print invoice ${invoice.invoiceNumber}`}>Print</button>
      <a className="ui-button ui-button--secondary" href={pdf} download={`${invoice.invoiceNumber}.pdf`}
        aria-label={`Download invoice ${invoice.invoiceNumber} as PDF`}><DownloadIcon size={16} /> PDF</a>
    </span>}
  </li>;
}
