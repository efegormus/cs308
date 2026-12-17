import assert from "node:assert/strict";
import test from "node:test";
import { browserStorage, chatIdentity, clearResume, loadResume, saveResume } from "./chat-resume.js";

function memory() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k), size: () => data.size };
}

test("the identity is the account id, or the guest of this browser", () => {
  assert.equal(chatIdentity({ id: 7 }), "account:7");
  assert.equal(chatIdentity(null), "guest");
  assert.equal(chatIdentity(undefined), "guest");
});

test("a saved conversation comes back for the same identity only", () => {
  const storage = memory();
  saveResume(storage, "account:7", 12);
  assert.equal(loadResume(storage, "account:7"), 12);
  assert.equal(loadResume(storage, "account:7"), 12);
});

test("another account, a logout or a guest never gets someone else's conversation, and it is removed", () => {
  const storage = memory();
  saveResume(storage, "account:7", 12);
  assert.equal(loadResume(storage, "account:8"), null);
  assert.equal(storage.size(), 0);
  saveResume(storage, "account:7", 12);
  assert.equal(loadResume(storage, "guest"), null);
  assert.equal(storage.size(), 0);
});

test("only the number and the identity are stored", () => {
  const storage = memory();
  saveResume(storage, "guest", 3);
  assert.deepEqual(JSON.parse(storage.getItem("siesta.support-chat")), { identity: "guest", conversationId: 3 });
});

test("broken, foreign or tampered values are ignored and removed", () => {
  for (const raw of ["not json", "{}", '{"identity":"guest","conversationId":"3"}', '{"identity":"guest","conversationId":0}', '{"identity":"guest","conversationId":1.5}']) {
    const storage = memory();
    storage.setItem("siesta.support-chat", raw);
    assert.equal(loadResume(storage, "guest"), null);
    assert.equal(storage.size(), 0);
  }
});

test("clearing works, and a missing or blocked storage never throws", () => {
  const storage = memory();
  saveResume(storage, "guest", 3);
  clearResume(storage);
  assert.equal(loadResume(storage, "guest"), null);
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.doesNotThrow(() => { saveResume(blocked, "guest", 1); clearResume(blocked); });
  assert.equal(loadResume(blocked, "guest"), null);
  assert.equal(loadResume(null, "guest"), null);
  assert.doesNotThrow(() => saveResume(null, "guest", 1));
  assert.equal(browserStorage(), null); // Node has no sessionStorage.
});
