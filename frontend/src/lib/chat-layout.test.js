import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("the launcher is in the shared Layout, so it is on every route and stays mounted between pages", () => {
  const layout = read("../components/Layout.jsx");
  assert.match(layout, /import ChatLauncher from "\.\/ChatLauncher\.jsx"/);
  assert.match(layout, /<ChatLauncher \/>/);
  assert.ok(layout.indexOf("<Outlet />") < layout.indexOf("<ChatLauncher />"));
});

test("the launcher is hidden for staff accounts and until the first account check is done", () => {
  const launcher = read("../components/ChatLauncher.jsx");
  assert.match(launcher, /!authReady \|\| !chatAvailableFor\(account\)\) return null/);
});

test("the chat never reads or stores a guest credential or a client-supplied role", () => {
  const sources = ["../hooks/useSupportChat.js", "../lib/chat-api.js", "../components/ChatLauncher.jsx"].map(read).join("\n");
  assert.doesNotMatch(sources, /localStorage|sessionStorage|document\.cookie|OnlineStore\.Chat/);
  assert.doesNotMatch(sources, /[{,]\s*role\s*:|JSON\.stringify/); // No identity or role is ever sent; the server decides.
});

test("the launcher styles use tokens, not fixed colors", () => {
  const css = read("../styles/chat.css");
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

test("the dev server forwards the hub's WebSocket to the backend", () => {
  assert.match(read("../../vite.config.js"), /"\/hubs": \{ target: "http:\/\/localhost:5200", ws: true \}/);
});
