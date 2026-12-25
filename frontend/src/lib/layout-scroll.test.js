import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const layout = readFileSync(new URL("../styles/layout.css", import.meta.url), "utf8");

// SCRUM-266: the sticky header needs the scroll padding for anchor jumps, but a focused control inside the header must not
// be scrolled for: typing in the header search used to move the page up by about 50 px with every letter.
test("anchor jumps keep their scroll padding below the sticky header", () => {
  assert.match(layout, /html \{ scroll-padding-top: var\(--header-height\); \}/);
  assert.match(layout, /@media \(max-width: 768px\) \{ html \{ scroll-padding-top: 128px; \} \}/);
});

test("the padding is off while focus is inside the header, and only then", () => {
  const rule = /html:has\(\.site-header :focus\) \{ scroll-padding-top: 0; \}/;
  assert.match(layout, rule);
  assert.ok(layout.search(rule) > layout.indexOf("@media (max-width: 768px)"), "the focus rule must come after both padding rules");
});
