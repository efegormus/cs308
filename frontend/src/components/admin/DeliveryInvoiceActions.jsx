import { useEffect, useRef, useState } from "react";
import { deliveryInvoiceError, fetchDeliveryInvoice } from "../../lib/delivery-invoice.js";
import Button from "../ui/Button.jsx";
import { DownloadIcon, FileTextIcon } from "./icons.jsx";

// A blob address is kept for a minute: long enough for the new tab or the download to read it.
const KEEP_BLOB_MS = 60000;

function keepFor(url) {
  setTimeout(() => URL.revokeObjectURL(url), KEEP_BLOB_MS);
}

function save(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  keepFor(url);
}

// SCRUM-232: View invoice and Download invoice on one delivery row of the product manager's Deliveries screen.
// Both are real buttons (Tab, Enter and Space work) named with the order, so a screen reader hears which invoice.
// While one is loading they are aria-disabled, not disabled, so keyboard focus stays on the pressed button.
// View opens the tab during the click (browsers block tabs opened later), then fills it once the PDF has arrived;
// if the PDF cannot be loaded the tab is closed again and the reason is shown under the buttons of that row (onError
// also lets the page end an expired session). Delivery status is never touched.
export default function DeliveryInvoiceActions({ delivery, onError, onDone }) {
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState("");
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  const orderId = delivery.orderId;

  async function run(kind) {
    if (busy) return;
    // Opened without noopener so the page keeps a handle to fill it; the opener link is cut right away.
    const tab = kind === "view" ? window.open("", "_blank") : null;
    if (tab) {
      try { tab.opener = null; tab.document.title = `Invoice for order #${orderId}`; tab.document.body.textContent = "Loading the invoice…"; } catch { /* another origin */ }
    }
    controller.current?.abort();
    controller.current = new AbortController();
    setBusy(kind); setProblem("");
    try {
      const file = await fetchDeliveryInvoice(orderId, { inline: kind === "view", signal: controller.current.signal });
      if (kind === "download") save(file.blob, file.fileName);
      else if (!tab || tab.closed) throw { kind: "popup-blocked" };
      else {
        const url = URL.createObjectURL(file.blob);
        tab.location.replace(url);
        keepFor(url);
      }
      onDone?.(kind === "view" ? `Invoice for order #${orderId} opened in a new tab.` : `Invoice ${file.fileName} downloaded.`);
    } catch (error) {
      tab?.close();
      if (error?.name === "AbortError") return;
      const message = deliveryInvoiceError(error, orderId);
      setProblem(message);
      onError?.(error, message);
    } finally {
      setBusy(null);
    }
  }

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
