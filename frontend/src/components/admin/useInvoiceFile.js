import { useEffect, useRef, useState } from "react";
import { printPdf } from "./printPdf.js";

// A blob address is kept for a minute: long enough for the new tab or the download to read it.
const KEEP_BLOB_MS = 60000;

function keepFor(url) {
  setTimeout(() => URL.revokeObjectURL(url), KEEP_BLOB_MS);
}

function openTab(title) {
  // Opened without noopener so the page keeps a handle to fill it; the opener link is cut right away.
  const tab = window.open("", "_blank");
  if (tab) {
    try { tab.opener = null; tab.document.title = title; tab.document.body.textContent = "Loading the invoice…"; } catch { /* another origin */ }
  }
  return tab;
}

function showInTab({ blob }, tab) {
  if (!tab || tab.closed) throw { kind: "popup-blocked" };
  const url = URL.createObjectURL(blob);
  tab.location.replace(url);
  keepFor(url);
}

function save({ blob, fileName }) {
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

const actions = { view: showInTab, download: save, print: printPdf };

/**
 * One row's invoice buttons (SCRUM-232, SCRUM-260): run("view"), run("download") or run("print"), one at a time.
 * View opens the tab during the click (browsers block tabs opened later), then fills it once the PDF has arrived;
 * if the PDF cannot be loaded the tab is closed again and `problem` holds the reason. onError also lets the page end
 * an expired session.
 *   load(kind, signal) → { blob, fileName }; explain(error) → text; done(kind, file) → text for screen readers
 */
export function useInvoiceFile({ title, load, explain, done, onError, onDone }) {
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState("");
  const controller = useRef(null); // Set while a PDF is on its way, so a second click in the same moment is ignored.
  useEffect(() => () => controller.current?.abort(), []);

  async function run(kind) {
    if (controller.current) return;
    const current = controller.current = new AbortController();
    const tab = kind === "view" ? openTab(title) : null;
    setBusy(kind); setProblem("");
    try {
      const file = await load(kind, current.signal);
      await actions[kind](file, tab);
      onDone?.(done(kind, file));
    } catch (error) {
      tab?.close();
      if (error?.name === "AbortError") return;
      const message = explain(error);
      setProblem(message);
      onError?.(error, message);
    } finally {
      controller.current = null;
      setBusy(null);
    }
  }
  return { busy, problem, run };
}
