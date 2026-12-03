import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// SCRUM-178: the status badge, step line and shared states use theme tokens only and respect reduced motion.
const css = name => readFileSync(new URL(`../styles/${name}.css`, import.meta.url), "utf8");

test("order-status.css uses theme tokens only, with no colors written out", () => {
  const source = css("order-status");
  assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  assert.doesNotMatch(source, /var\(--[\w-]+,/);
  assert.match(source, /\.order-status-badge--progress \{ --tone: var\(--accent\); \}/);
  assert.match(source, /\.order-status-badge--success \{ --tone: var\(--ok-fg\); \}/);
  assert.match(source, /\.order-status-badge--danger \{ --tone: var\(--danger\); \}/);
});

test("the old interim status pills are gone from orders.css and role-home.css", () => {
  assert.doesNotMatch(css("orders"), /\.order-badge|\.order-step/);
  assert.doesNotMatch(css("role-home"), /\.dash-status/);
});

test("the skeleton shimmer stops when the person asks for less motion", () => {
  const source = css("request-states");
  assert.match(source, /@media \(prefers-reduced-motion: reduce\) \{ \.skeleton-bar \{ animation: none; \} \}/);
  assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b|rgba?\(/i);
});
