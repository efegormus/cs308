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
  const sources = ["../hooks/useSupportChat.js", "../lib/chat-api.js", "../lib/chat-attachments.js", "../lib/chat-resume.js", "../components/ChatLauncher.jsx"].map(read).join("\n");
  assert.doesNotMatch(sources, /localStorage|document\.cookie|OnlineStore\.Chat/);
  assert.doesNotMatch(sources, /[{,]\s*role\s*:/); // No role is ever sent or stored; the server decides.
});

test("the launcher styles use tokens, not fixed colors", () => {
  const css = read("../styles/chat.css");
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

test("the dev server forwards the hub's WebSocket to the backend", () => {
  assert.match(read("../../vite.config.js"), /"\/hubs": \{ target: "http:\/\/localhost:5200", ws: true \}/);
});

test("only the conversation number is remembered, in this tab's sessionStorage and only through chat-resume.js", () => {
  const resume = read("../lib/chat-resume.js");
  assert.match(resume, /globalThis\.sessionStorage/);
  assert.match(resume, /JSON\.stringify\(\{ identity, conversationId \}\)/);
  for (const path of ["../hooks/useSupportChat.js", "../lib/chat-api.js", "../lib/chat-attachments.js", "../components/ChatLauncher.jsx", "../components/ChatTranscript.js"]) {
    assert.doesNotMatch(read(path), /sessionStorage/, path);
  }
});

test("the file picker offers exactly the types the server accepts and a file input stays out of the tab order", () => {
  const launcher = read("../components/ChatLauncher.jsx");
  assert.match(launcher, /type="file" accept=\{ACCEPT\}/);
  assert.match(launcher, /className="chat-file-input" tabIndex=\{-1\}/);
});

test("the hook handles the Closed event, forgets the stored conversation and does not wait for a refused send", () => {
  const hook = read("../hooks/useSupportChat.js");
  assert.match(hook, /onClosed: conversation => \{[\s\S]*closedUpdate\(conversationId\.current, conversation\)[\s\S]*clearResume\(browserStorage\(\)\)/);
});

test("the footer keeps room for the floating launcher on a phone", () => {
  const css = read("../styles/site-footer.css");
  assert.match(css, /@media \(max-width: 480px\) \{\s*\.site-footer \{ padding-bottom: calc\(var\(--touch-target\) \+ 2 \* var\(--space-md\)\); \}/);
});

test("the message field takes the focus back after a send ends, not while it is still disabled", () => {
  const launcher = read("../components/ChatLauncher.jsx");
  assert.match(launcher, /const refocus = useRef\(false\)/);
  assert.match(launcher, /if \(!chat\.canSend\(draft, file != null\)\) return;\s*refocus\.current = true;/);
  assert.match(launcher, /if \(!chat\.sending && refocus\.current\) \{\s*refocus\.current = false;\s*field\.current\?\.focus\(\);\s*\}\s*\}, \[chat\.sending\]\)/);
  const submit = launcher.slice(launcher.indexOf("async function submit"), launcher.indexOf("function chooseFile"));
  assert.doesNotMatch(submit, /field\.current\?\.focus\(\)/); // Right after the await the field is still disabled.
  assert.match(launcher, /disabled=\{chat\.sending\}/);
});
