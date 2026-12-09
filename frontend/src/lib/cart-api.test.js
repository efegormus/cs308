import test from "node:test";
import assert from "node:assert/strict";
import { addCartItem, CartError, fetchCart, lineLimitNote, parseCart, removeCartItem, setCartItemQuantity } from "./cart-api.js";

const line = {
  productId: 10, name: "Phone Ten", unitPrice: 100.5, quantity: 2, stockQuantity: 5,
  imageUrl: null, lineTotal: 201, available: true
};
const cart = { items: [line], itemCount: 2, total: 201 };

function mockFetch(response) {
  const calls = [];
  globalThis.fetch = async (path, init) => {
    calls.push({ path, init });
    return response;
  };
  return calls;
}

test("parseCart accepts the documented shape, including an empty cart", () => {
  assert.equal(parseCart(cart), cart);
  const empty = { items: [], itemCount: 0, total: 0 };
  assert.equal(parseCart(empty), empty);
});

test("parseCart rejects a body that is not a cart", () => {
  assert.equal(parseCart(null), null);
  assert.equal(parseCart({}), null);
  assert.equal(parseCart({ items: "x", itemCount: 0, total: 0 }), null);
  assert.equal(parseCart({ items: [], itemCount: 1.5, total: 0 }), null);
  assert.equal(parseCart({ items: [], itemCount: 0, total: -1 }), null);
  assert.equal(parseCart({ ...cart, items: [{ ...line, quantity: 0 }] }), null);
  assert.equal(parseCart({ ...cart, items: [{ ...line, available: "yes" }] }), null);
  assert.equal(parseCart({ ...cart, items: [{ ...line, unitPrice: "100" }] }), null);
});

test("fetchCart reads GET /api/cart", async () => {
  const calls = mockFetch(Response.json(cart));
  assert.deepEqual(await fetchCart(), cart);
  assert.equal(calls[0].path, "/api/cart");
  assert.equal(calls[0].init.method, "GET");
});

test("fetchCart reports the HTTP status of a failure", async () => {
  mockFetch(new Response("{}", { status: 503 }));
  await assert.rejects(fetchCart(), error => error instanceof CartError && error.status === 503);
});

test("fetchCart rejects an unusable body without a status", async () => {
  mockFetch(new Response("not json"));
  await assert.rejects(fetchCart(), error => error instanceof CartError && error.status === undefined);
  mockFetch(Response.json({ items: [{}] }));
  await assert.rejects(fetchCart(), error => error instanceof CartError && error.status === undefined);
});

test("removeCartItem sends DELETE with the CSRF token and returns the cart", async () => {
  const calls = mockFetch(Response.json({ items: [], itemCount: 0, total: 0 }));
  const result = await removeCartItem(10, "token-1");
  assert.deepEqual(result, { items: [], itemCount: 0, total: 0 });
  assert.equal(calls[0].path, "/api/cart/items/10");
  assert.equal(calls[0].init.method, "DELETE");
  assert.equal(calls[0].init.headers["X-CSRF-TOKEN"], "token-1");
});

test("removeCartItem refuses a product id that is not a positive integer", () => {
  for (const id of [0, -1, 1.5, "10", NaN]) {
    assert.throws(() => removeCartItem(id, "t"), CartError);
  }
});

test("setCartItemQuantity sends PUT with the CSRF token and a JSON quantity", async () => {
  const calls = mockFetch(Response.json(cart));
  assert.deepEqual(await setCartItemQuantity(10, 3, "token-2"), cart);
  assert.equal(calls[0].path, "/api/cart/items/10");
  assert.equal(calls[0].init.method, "PUT");
  assert.equal(calls[0].init.headers["X-CSRF-TOKEN"], "token-2");
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0].init.body), { quantity: 3 });
});

test("setCartItemQuantity reports the status of a refusal (409 stock, 404 gone)", async () => {
  mockFetch(new Response("{}", { status: 409 }));
  await assert.rejects(setCartItemQuantity(10, 3, "t"), error => error instanceof CartError && error.status === 409);
  mockFetch(new Response("{}", { status: 404 }));
  await assert.rejects(setCartItemQuantity(10, 3, "t"), error => error instanceof CartError && error.status === 404);
});

test("setCartItemQuantity refuses a quantity outside 1..99 and a bad product id", () => {
  for (const quantity of [0, -1, 100, 1.5, "2", NaN]) {
    assert.throws(() => setCartItemQuantity(10, quantity, "t"), CartError);
  }
  assert.throws(() => setCartItemQuantity(0, 1, "t"), CartError);
});

test("addCartItem posts the product and quantity with the CSRF header", async () => {
  const calls = mockFetch({ ok: true, json: async () => cart });
  assert.equal(await addCartItem(10, 2, "tok"), cart);
  assert.equal(calls[0].path, "/api/cart/items");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["X-CSRF-TOKEN"], "tok");
  assert.deepEqual(JSON.parse(calls[0].init.body), { productId: 10, quantity: 2 });
});

test("addCartItem rejects bad input before any request and reports the HTTP status", async () => {
  const calls = mockFetch({ ok: false, status: 409 });
  assert.throws(() => addCartItem(0, 1, "tok"), CartError);
  assert.throws(() => addCartItem(10, 0, "tok"), CartError);
  assert.throws(() => addCartItem(10, 100, "tok"), CartError);
  assert.equal(calls.length, 0);
  await assert.rejects(addCartItem(10, 1, "tok"), error => error.status === 409);
});

// SCRUM-219: a disabled + says why.
test("a cart line at its limit says so, and one that can still grow says nothing", () => {
  assert.equal(lineLimitNote({ quantity: 2, stockQuantity: 5 }), null);
  assert.equal(lineLimitNote({ quantity: 5, stockQuantity: 5 }), "No more stock.");
  assert.equal(lineLimitNote({ quantity: 3, stockQuantity: 1 }), "No more stock.");
  assert.equal(lineLimitNote({ quantity: 1, stockQuantity: 1 }), "No more stock.");
  assert.equal(lineLimitNote({ quantity: 98, stockQuantity: 500 }), null);
  assert.equal(lineLimitNote({ quantity: 99, stockQuantity: 500 }), "Up to 99 of one product.");
  assert.equal(lineLimitNote({ quantity: 99, stockQuantity: 99 }), "No more stock.");
  // Nothing in stock is the "unavailable" warning's job, not this note's.
  assert.equal(lineLimitNote({ quantity: 1, stockQuantity: 0 }), null);
});
