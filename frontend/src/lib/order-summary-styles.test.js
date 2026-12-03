import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// SCRUM-179: the status summary tiles use theme tokens only, are 2-column safe on a phone and respect reduced motion.
const css = readFileSync(new URL("../styles/role-home.css", import.meta.url), "utf8");
const summary = css.slice(css.indexOf("The order status summary (SCRUM-179)"));

test("the summary styles use theme tokens only, with no colors written out", () => {
  assert.ok(summary.length > 200);
  assert.doesNotMatch(summary, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  assert.doesNotMatch(summary, /var\(--[\w-]+,/);
});

test("the tiles wrap into columns that fit a 375px screen and the lift stops under reduced motion", () => {
  assert.match(summary, /repeat\(auto-fit, minmax\(9rem, 1fr\)\)/);
  assert.match(summary, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.status-tile \{ transition: none; \}[\s\S]*transform: none/);
});
