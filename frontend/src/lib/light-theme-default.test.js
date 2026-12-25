import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// SCRUM-255: every page opens with the light theme, even when the visitor's system is set to dark.
const src = new URL("../", import.meta.url);
const stylesheets = dir => readdirSync(new URL(dir, src), { recursive: true })
  .filter(name => name.endsWith(".css"))
  .map(name => [`${dir}${name}`, readFileSync(new URL(`${dir}${name}`, src), "utf8")]);
const all = [...stylesheets("styles/"), ...stylesheets("components/")];

test("no stylesheet switches to the dark theme from the system setting", () => {
  assert.ok(all.length > 10, "the stylesheets were not found");
  for (const [name, text] of all) assert.doesNotMatch(text, /prefers-color-scheme:\s*dark/, name);
});

test("the root asks for light form controls and keeps the dark values behind data-theme", () => {
  const tokens = readFileSync(new URL("styles/design-system.css", src), "utf8");
  assert.match(tokens, /:root \{\n  color-scheme: light;/);
  assert.match(tokens, /:root\[data-theme="dark"\] \{[^}]*--bg: #0e131a;/s);
});

test("no script turns the dark theme on", () => {
  const scripts = readdirSync(src, { recursive: true }).filter(n => /\.jsx?$/.test(n) && !n.endsWith(".test.js"));
  for (const name of scripts) {
    const text = readFileSync(new URL(name, src), "utf8");
    assert.doesNotMatch(text, /prefers-color-scheme|dataset\.theme|data-theme/, name);
  }
});
