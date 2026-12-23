import test from "node:test";
import assert from "node:assert/strict";
import { printPdf } from "../components/admin/printPdf.js";

// The few browser parts that printPdf uses. `print` decides what the framed PDF viewer does.
function fakeBrowser(t, print) {
  const live = new Set(), frames = [];
  let made = 0;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(URL, "createObjectURL", () => { const url = `blob:${++made}`; live.add(url); return url; });
  t.mock.method(URL, "revokeObjectURL", url => live.delete(url));
  globalThis.document = {
    createElement: () => {
      const frame = Object.assign(new EventTarget(), { style: {}, setAttribute() {}, remove() { frames.splice(frames.indexOf(frame), 1); },
        contentWindow: Object.assign(new EventTarget(), { focus() {}, print }) });
      return frame;
    },
    body: { append: frame => frames.push(frame) }
  };
  t.after(() => { delete globalThis.document; });
  return { live, frames, load: () => frames.at(-1).dispatchEvent(new Event("load")) };
}

test("the frame and its blob address go when the print dialog closes", async t => {
  const page = fakeBrowser(t, () => {});
  const printing = printPdf({ blob: {} });
  page.load();
  await printing;
  assert.deepEqual([page.frames.length, page.live.size], [1, 1]);
  page.frames[0].contentWindow.dispatchEvent(new Event("afterprint"));
  t.mock.timers.tick(1);
  assert.deepEqual([page.frames.length, page.live.size], [0, 0]);
});

test("another print replaces the frame, and a silent browser is cleaned up after a minute", async t => {
  const page = fakeBrowser(t, () => {});
  for (let i = 0; i < 3; i++) {
    const printing = printPdf({ blob: {} });
    page.load();
    await printing;
    assert.deepEqual([page.frames.length, page.live.size], [1, 1]);
  }
  t.mock.timers.tick(60000);
  assert.deepEqual([page.frames.length, page.live.size], [0, 0]);
});

test("a browser that refuses to print, or never loads the PDF, is reported and leaves nothing behind", async t => {
  const page = fakeBrowser(t, () => { throw new DOMException("Blocked", "SecurityError"); });
  const refused = assert.rejects(printPdf({ blob: {} }), { kind: "print-blocked" });
  page.load();
  await refused;
  const silent = assert.rejects(printPdf({ blob: {} }), { kind: "print-blocked" });
  t.mock.timers.tick(10000);
  await silent;
  assert.deepEqual([page.frames.length, page.live.size], [0, 0]);
});
