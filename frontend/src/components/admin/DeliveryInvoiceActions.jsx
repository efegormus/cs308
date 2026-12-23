import { deliveryInvoiceError, fetchDeliveryInvoice } from "../../lib/delivery-invoice.js";
import Button from "../ui/Button.jsx";
import { DownloadIcon, FileTextIcon } from "./icons.jsx";
import { useInvoiceFile } from "./useInvoiceFile.js";

// SCRUM-232: View invoice and Download invoice on one delivery row of the product manager's Deliveries screen.
// Both are real buttons (Tab, Enter and Space work) named with the order, so a screen reader hears which invoice.
// While one is loading they are aria-disabled, not disabled, so keyboard focus stays on the pressed button.
// If the PDF cannot be loaded the reason is shown under the buttons of that row. Delivery status is never touched.
export default function DeliveryInvoiceActions({ delivery, onError, onDone }) {
  const orderId = delivery.orderId;
  const { busy, problem, run } = useInvoiceFile({
    title: `Invoice for order #${orderId}`,
    load: (kind, signal) => fetchDeliveryInvoice(orderId, { inline: kind === "view", signal }),
    explain: error => deliveryInvoiceError(error, orderId),
    done: (kind, file) => kind === "view" ? `Invoice for order #${orderId} opened in a new tab.` : `Invoice ${file.fileName} downloaded.`,
    onError, onDone
  });

  return <div className="product-delivery-invoice" role="group" aria-label={`Invoice for order #${orderId}`}>
    <Button variant="secondary" onClick={() => run("view")} aria-disabled={!!busy || undefined} aria-busy={busy === "view"}
      aria-label={`View invoice for order #${orderId} (opens in a new tab)`}>
      <FileTextIcon size={16} /> {busy === "view" ? "Opening…" : "View invoice"}</Button>
    <Button variant="secondary" onClick={() => run("download")} aria-disabled={!!busy || undefined} aria-busy={busy === "download"}
      aria-label={`Download invoice for order #${orderId} as PDF`}>
      <DownloadIcon size={16} /> {busy === "download" ? "Downloading…" : "Download invoice"}</Button>
    {problem && <p className="product-invoice-error" role="alert">{problem}</p>}
  </div>;
}
