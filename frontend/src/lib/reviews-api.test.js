import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { fetchProductReviews, isProductReviews, ratingDistribution } from "./reviews-api.js";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const empty = { productId: 1, averageRating: null, ratingCount: 0, comments: [], nextAfterId: null };
const rated = { ...empty, averageRating: 4.5, ratingCount: 2,
  comments: [{ id: 3, authorName: "Buyer", body: "Approved", createdAt: "2026-11-18T12:00:00Z" }] };

test("accepts empty and rated product review pages", () => {
  assert.ok(isProductReviews(empty)); assert.ok(isProductReviews(rated));
});
test("rejects invalid averages and counts", () => {
  for (const value of [null, {}, { ...rated, averageRating: 6 }, { ...rated, ratingCount: -1 },
    { ...rated, averageRating: null }, { ...empty, averageRating: 0 }]) assert.equal(isProductReviews(value), false);
});
test("rejects malformed comments and cursors", () => {
  assert.equal(isProductReviews({ ...rated, comments: [{ id: 3, body: "text" }] }), false);
  assert.equal(isProductReviews({ ...rated, nextAfterId: -1 }), false);
  assert.equal(isProductReviews({ ...rated, comments: [{ ...rated.comments[0], createdAt: "invalid" }] }), false);
});
test("fetches the requested product and approved-comment cursor", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/products/1/reviews?afterId=3");
    assert.equal(options.headers.Accept, "application/json");
    return new Response(JSON.stringify(rated));
  };
  assert.deepEqual(await fetchProductReviews(1, { afterId: 3 }),
    { ...rated, ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
});
test("does not expose server error bodies", async () => {
  globalThis.fetch = async () => new Response("PRIVATE", { status: 503 });
  await assert.rejects(fetchProductReviews(1), error => error.status === 503 && !JSON.stringify(error).includes("PRIVATE"));
});
test("rejects malformed JSON and the wrong product", async () => {
  globalThis.fetch = async () => new Response("<html>");
  await assert.rejects(fetchProductReviews(1), { kind: "invalid-response" });
  globalThis.fetch = async () => new Response(JSON.stringify({ ...rated, productId: 2 }));
  await assert.rejects(fetchProductReviews(1), { kind: "invalid-response" });
});
test("refuses unsafe ids and an already aborted read without fetching", async () => {
  globalThis.fetch = () => { throw new Error("must not fetch"); };
  await assert.rejects(fetchProductReviews(-1), { kind: "invalid-request" });
  await assert.rejects(fetchProductReviews(1, { signal: AbortSignal.abort() }), error => error.name === "AbortError");
});

const zero = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
test("the rating distribution counts a missing star key, or a missing object, as 0", () => {
  assert.deepEqual(ratingDistribution({ 1: 0, 2: 1, 3: 1, 4: 3, 5: 7 }), { 1: 0, 2: 1, 3: 1, 4: 3, 5: 7 });
  assert.deepEqual(ratingDistribution({ 4: 2, 5: 1 }), { ...zero, 4: 2, 5: 1 });
  assert.deepEqual(ratingDistribution({}), zero);
  assert.deepEqual(ratingDistribution(undefined), zero);
  assert.deepEqual(ratingDistribution({ 0: 4, 6: 1, 5: 2 }), { ...zero, 5: 2 });
});
test("a review page with a broken distribution is rejected, one without it is accepted", () => {
  assert.ok(isProductReviews({ ...rated, ratingDistribution: { 4: 1, 5: 1 } }));
  for (const bad of [[], "5", { 5: -1 }, { 4: 1.5 }, { 3: "1" }])
    assert.equal(isProductReviews({ ...rated, ratingDistribution: bad }), false);
});
test("fetchProductReviews always returns all five star keys", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ ...rated, ratingDistribution: { 4: 1, 5: 1 } }));
  assert.deepEqual((await fetchProductReviews(1)).ratingDistribution, { ...zero, 4: 1, 5: 1 });
});
