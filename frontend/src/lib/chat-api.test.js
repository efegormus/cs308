import assert from "node:assert/strict";
import test from "node:test";
import { ChatError, createChatClient, startConversation } from "./chat-api.js";

function fakeConnection() {
  const handlers = {};
  const calls = [];
  const connection = {
    handlers, calls, replies: {}, startError: null,
    on: (name, fn) => { handlers[name] = fn; },
    onreconnecting: fn => { handlers.reconnecting = fn; },
    onreconnected: fn => { handlers.reconnected = fn; },
    onclose: fn => { handlers.close = fn; },
    async start() { calls.push(["start"]); if (connection.startError) throw connection.startError; },
    async stop() { calls.push(["stop"]); },
    async invoke(name, ...args) {
      calls.push([name, ...args]);
      const reply = connection.replies[name];
      return typeof reply === "function" ? reply(...args) : reply;
    }
  };
  return connection;
}

test("starting a conversation posts with the CSRF token and returns the parsed conversation", async () => {
  const original = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ id: 9, status: "Waiting", agentId: null, createdAt: "t" }), { status: 201 }); };
  try {
    assert.deepEqual(await startConversation("tok"), { id: 9, status: "waiting" });
    assert.equal(seen.url, "/api/chat/conversations");
    assert.equal(seen.init.method, "POST");
    assert.equal(seen.init.headers["X-CSRF-TOKEN"], "tok");
  } finally { globalThis.fetch = original; }
});

test("starting fails with the HTTP status, and a bad body is an error too", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("{}", { status: 429 });
    await assert.rejects(startConversation("t"), error => error instanceof ChatError && error.status === 429);
    globalThis.fetch = async () => new Response(JSON.stringify({ id: "x" }), { status: 201 });
    await assert.rejects(startConversation("t"), error => error instanceof ChatError && error.status === undefined);
    globalThis.fetch = async () => new Response("not json", { status: 201 });
    await assert.rejects(startConversation("t"), ChatError);
  } finally { globalThis.fetch = original; }
});

test("the client reports connecting and connected, and failed when the start fails", async () => {
  const states = [];
  const fake = fakeConnection();
  const client = createChatClient({ onState: s => states.push(s), build: () => fake });
  await client.start();
  assert.deepEqual(states, ["connecting", "connected"]);
  fake.startError = new Error("no");
  await assert.rejects(client.start());
  assert.equal(states.at(-1), "failed");
});

test("reconnecting, reconnected and close events become states", () => {
  const states = [];
  const fake = fakeConnection();
  createChatClient({ onState: s => states.push(s), build: () => fake });
  fake.handlers.reconnecting(); fake.handlers.reconnected(); fake.handlers.close();
  assert.deepEqual(states, ["reconnecting", "connected", "failed"]);
});

test("live messages and claims reach the handlers only when they have the documented shape", () => {
  const messages = []; const claims = [];
  const fake = fakeConnection();
  createChatClient({ onMessage: (id, m) => messages.push([id, m.id]), onClaimed: c => claims.push(c.status), build: () => fake });
  fake.handlers.Message(5, { id: 1, sender: "Agent", body: "Hi", sentAt: "t", attachments: [] });
  fake.handlers.Message(5, { id: "bad" });
  fake.handlers.Message("5", { id: 2, sender: "Agent", body: "x", sentAt: "t" });
  fake.handlers.Claimed({ id: 5, status: "Active", agentId: 3, createdAt: "t" });
  fake.handlers.Claimed({ nope: true });
  assert.deepEqual(messages, [[5, 1]]);
  assert.deepEqual(claims, ["active"]);
});

test("join and send call the hub; send returns the saved message and rejects an unusable reply", async () => {
  const fake = fakeConnection();
  const client = createChatClient({ build: () => fake });
  fake.replies.Send = (id, body) => ({ id: 7, sender: "Guest", body, sentAt: "t", attachments: [] });
  await client.join(5);
  assert.deepEqual((await client.send(5, "hello")).body, "hello");
  assert.deepEqual(fake.calls.slice(0, 2), [["Join", 5], ["Send", 5, "hello"]]);
  fake.replies.Send = () => ({ nope: 1 });
  await assert.rejects(client.send(5, "x"), ChatError);
});

test("history follows the cursor until the server has no next page", async () => {
  const fake = fakeConnection();
  const client = createChatClient({ build: () => fake });
  const row = id => ({ id, sender: "Guest", body: `m${id}`, sentAt: "t", attachments: [] });
  fake.replies.History = (id, after) => after === 0 ? { messages: [row(1), row(2)], nextAfterId: 2 } : { messages: [row(3), { bad: 1 }], nextAfterId: null };
  const messages = await client.history(5);
  assert.deepEqual(messages.map(m => m.id), [1, 2, 3]);
  assert.deepEqual(fake.calls.map(c => c.slice(0, 3)), [["History", 5, 0], ["History", 5, 2]]);
  fake.calls.length = 0;
  await client.history(5, 3);
  assert.deepEqual(fake.calls[0], ["History", 5, 3]);
});

test("a Closed event reaches the handler as a closed conversation, and a broken one is ignored", () => {
  const closed = [];
  const fake = fakeConnection();
  createChatClient({ onClosed: c => closed.push([c.id, c.status]), build: () => fake });
  fake.handlers.Closed({ id: 5, status: "Closed", agentId: 3, createdAt: "t", closedAt: "t" });
  fake.handlers.Closed({ id: "x", status: "Closed" });
  fake.handlers.Closed({ id: 5, status: "Gone" });
  fake.handlers.Closed(null);
  assert.deepEqual(closed, [[5, "closed"]]);
});

test("joining after a missed event restores the current status", async () => {
  const fake = fakeConnection();
  const client = createChatClient({ build: () => fake });
  for (const status of ["Waiting", "Active", "Closed"]) {
    fake.replies.Join = id => ({ id, status });
    assert.deepEqual(await client.join(5), { id: 5, status: status.toLowerCase() });
  }
});
