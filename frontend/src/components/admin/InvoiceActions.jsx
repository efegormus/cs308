import { fetchInvoicePdf, invoicePdfError } from "../../lib/invoice-list.js";
import Button from "../ui/Button.jsx";
import { DownloadIcon } from "./icons.jsx";
import { useInvoiceFile } from "./useInvoiceFile.js";

// Open, Print and PDF on one row of the sales manager's Invoices screen (SCRUM-86). All three fetch the file
// first, so a missing PDF or an ended session is explained under the row (SCRUM-260). While one is loading they are
// aria-disabled, not disabled, so keyboard focus stays on the pressed button.
export default function InvoiceActions({ invoice, onError, onDone }) {
  const { orderId, invoiceNumber } = invoice;
  const { busy, problem, run } = useInvoiceFile({
    title: `Invoice ${invoiceNumber}`,
    load: (kind, signal) => fetchInvoicePdf(orderId, { inline: kind !== "download", signal }),
    explain: error => invoicePdfError(error, invoiceNumber),
    done: kind => kind === "view" ? `Invoice ${invoiceNumber} opened in a new tab.`
      : kind === "print" ? `Invoice ${invoiceNumber} sent to the print dialog.` : `Invoice ${invoiceNumber} downloaded.`,
    onError, onDone
  });
  const state = kind => ({ "aria-disabled": !!busy || undefined, "aria-busy": busy === kind });

  return <>
    <span className="admin-invoice-actions" role="group" aria-label={`Invoice ${invoiceNumber}`}>
      <Button variant="secondary" onClick={() => run("view")} {...state("view")}
        aria-label={`Open invoice ${invoiceNumber} (opens in a new tab)`}>Open</Button>
      <Button variant="secondary" onClick={() => run("print")} {...state("print")}
        aria-label={`Print invoice ${invoiceNumber}`}>Print</Button>
      <Button variant="secondary" onClick={() => run("download")} {...state("download")}
        aria-label={`Download invoice ${invoiceNumber} as PDF`}><DownloadIcon size={16} /> PDF</Button>
    </span>
    {problem && <p className="admin-invoice-problem" role="alert">{problem}</p>}
  </>;
}
