import { fetchInvoicePdf, invoicePdfError, invoicePdfUrl } from "../../lib/invoice-list.js";
import Button from "../ui/Button.jsx";
import { DownloadIcon } from "./icons.jsx";
import { useInvoiceFile } from "./useInvoiceFile.js";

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

// Open, Print and PDF on one row of the sales manager's Invoices screen (SCRUM-86). Open and PDF fetch the file first,
// so a missing PDF or an ended session is explained under the row (SCRUM-260). While one is loading they are
// aria-disabled, not disabled, so keyboard focus stays on the pressed button.
export default function InvoiceActions({ invoice, onError, onDone }) {
  const { orderId, invoiceNumber } = invoice;
  const { busy, problem, run } = useInvoiceFile({
    title: `Invoice ${invoiceNumber}`,
    load: (kind, signal) => fetchInvoicePdf(orderId, { inline: kind !== "download", signal }),
    explain: error => invoicePdfError(error, invoiceNumber),
    done: kind => kind === "view" ? `Invoice ${invoiceNumber} opened in a new tab.` : `Invoice ${invoiceNumber} downloaded.`,
    onError, onDone
  });
  const state = kind => ({ "aria-disabled": !!busy || undefined, "aria-busy": busy === kind });

  return <>
    <span className="admin-invoice-actions" role="group" aria-label={`Invoice ${invoiceNumber}`}>
      <Button variant="secondary" onClick={() => run("view")} {...state("view")}
        aria-label={`Open invoice ${invoiceNumber} (opens in a new tab)`}>Open</Button>
      <button type="button" className="ui-button ui-button--secondary" onClick={() => printPdf(`${invoicePdfUrl(orderId)}?inline=true`)}
        aria-label={`Print invoice ${invoiceNumber}`}>Print</button>
      <Button variant="secondary" onClick={() => run("download")} {...state("download")}
        aria-label={`Download invoice ${invoiceNumber} as PDF`}><DownloadIcon size={16} /> PDF</Button>
    </span>
    {problem && <p className="admin-invoice-problem" role="alert">{problem}</p>}
  </>;
}
