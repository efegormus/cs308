// Prints a fetched PDF from a hidden frame, so the manager gets the print dialog without leaving the list (SCRUM-86,
// SCRUM-260). The frame shows a blob: address, which the page's policy allows with frame-src blob: (SecurityHeaders.cs);
// the API's own address can never be framed (frame-ancestors 'none').
const LOAD_LIMIT_MS = 10000;
const KEEP_MS = 60000; // For a browser that never says the dialog closed.

let clear = null; // Removes the current frame and its blob address. There is never more than one.

/** Resolves once the print dialog was asked for; throws { kind: "print-blocked" } when the browser refuses. */
export function printPdf({ blob }) {
  clear?.();
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  let timer;
  const done = clear = () => {
    clearTimeout(timer);
    frame.remove();
    URL.revokeObjectURL(url);
    if (clear === done) clear = null;
  };
  frame.title = "Invoice to print";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  return new Promise((resolve, reject) => {
    const refuse = () => { done(); reject({ kind: "print-blocked" }); };
    timer = setTimeout(refuse, LOAD_LIMIT_MS);
    frame.addEventListener("load", () => {
      clearTimeout(timer);
      try {
        frame.contentWindow.addEventListener("afterprint", () => setTimeout(done, 0), { once: true });
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch { refuse(); return; }
      timer = setTimeout(done, KEEP_MS);
      resolve();
    }, { once: true });
    frame.src = url;
    document.body.append(frame);
  });
}
