import test from "node:test";
import assert from "node:assert/strict";
import { formatPrice, productImageUrls, ratingSummary, safeImageUrl, specRow, stockLabel, stockPill, stockStatus, stockTone } from "./product-display.js";

const base = "http://localhost:5173/products";

test("formatPrice shows Turkish lira", () => {
  const text = formatPrice(43000.5);
  assert.ok(text.includes("43.000,50"), text);
  assert.ok(text.includes("₺"), text);
  assert.ok(formatPrice(0).includes("0,00"));
});

test("safeImageUrl keeps absolute http and https URLs", () => {
  assert.equal(safeImageUrl("https://cdn.example.com/pixel.jpg", base), "https://cdn.example.com/pixel.jpg");
  assert.equal(safeImageUrl("http://cdn.example.com/pixel.jpg", base), "http://cdn.example.com/pixel.jpg");
});

test("safeImageUrl resolves a relative URL against the page", () => {
  assert.equal(safeImageUrl("/images/pixel.jpg", base), "http://localhost:5173/images/pixel.jpg");
  assert.equal(safeImageUrl("pixel.jpg", base), "http://localhost:5173/pixel.jpg");
});

test("safeImageUrl rejects other schemes", () => {
  for (const value of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:image/svg+xml,<svg/>", "file:///etc/passwd",
    "ftp://example.com/a.jpg", "blob:http://localhost/1"]) {
    assert.equal(safeImageUrl(value, base), null, value);
  }
});

test("safeImageUrl returns null for a missing or unusable value", () => {
  for (const value of [undefined, null, "", 42, {}]) assert.equal(safeImageUrl(value, base), null);
  assert.equal(safeImageUrl("http://", base), null);
  assert.equal(safeImageUrl("/relative.jpg", "not a base"), null, "a relative URL needs a valid base");
});

test("stockLabel says how many are available", () => {
  assert.deepEqual(stockLabel(12), { inStock: true, text: "In stock · 12 available" });
  assert.deepEqual(stockLabel(1), { inStock: true, text: "Low stock · 1 available" });
});

test("stockLabel says out of stock for 0", () => {
  assert.deepEqual(stockLabel(0), { inStock: false, text: "Out of stock" });
});

test("stockStatus gives the card's status without the count", () => {
  assert.deepEqual(stockStatus(12), { inStock: true, text: "In stock" });
  assert.deepEqual(stockStatus(1), { inStock: true, text: "In stock" });
  assert.deepEqual(stockStatus(0), { inStock: false, text: "Out of stock" });
  assert.deepEqual(stockStatus(undefined), { inStock: false, text: "Out of stock" });
});

test("specRow prefers the brand", () => {
  assert.deepEqual(specRow({ brandName: "Nova", description: "A phone" }), { kind: "brand", text: "Nova" });
});

test("specRow falls back to the first line of the description", () => {
  assert.deepEqual(specRow({ brandName: null, description: "  6.1-inch screen\r\nSecond line" }),
    { kind: "description", text: "6.1-inch screen" });
  assert.deepEqual(specRow({ description: "One line" }), { kind: "description", text: "One line" });
});

test("specRow is null without a brand or a description", () => {
  assert.equal(specRow({ brandName: null, description: null }), null);
  assert.equal(specRow({ brandName: "", description: "   " }), null);
  assert.equal(specRow({}), null);
});

test("ratingSummary shows the average and the count of a rated product", () => {
  const summary = ratingSummary({ averageRating: 4.3, ratingCount: 3 });
  assert.equal(summary.rated, true);
  assert.equal(summary.text, "4.3 (3)");
  assert.equal(summary.label, "Rated 4.3 out of 5 from 3 ratings");
});

test("ratingSummary uses the singular for one rating and keeps a trailing zero", () => {
  const summary = ratingSummary({ averageRating: 5, ratingCount: 1 });
  assert.equal(summary.text, "5.0 (1)");
  assert.equal(summary.label, "Rated 5.0 out of 5 from 1 rating");
});

test("ratingSummary says so when nobody rated yet", () => {
  for (const product of [{ averageRating: null, ratingCount: 0 }, { ratingCount: 0 }]) {
    assert.deepEqual(ratingSummary(product), { rated: false, count: 0, average: null, text: "No ratings yet", label: "No ratings yet" });
  }
});

test("ratingSummary returns null for data that is not a rating", () => {
  for (const product of [undefined, {}, { averageRating: 4, ratingCount: -1 }, { averageRating: 4, ratingCount: 1.5 },
    { averageRating: null, ratingCount: 2 }, { averageRating: 0, ratingCount: 2 }, { averageRating: 5.1, ratingCount: 2 },
    { averageRating: "4", ratingCount: 2 }]) {
    assert.equal(ratingSummary(product), null, JSON.stringify(product));
  }
});

// SCRUM-176: the stock pill on a product card.
test("stockTone is out for 0 and anything that is not a count, low up to the threshold and in above it", () => {
  for (const value of [0, -3, undefined, null, NaN, "5"]) assert.equal(stockTone(value), "out", String(value));
  assert.equal(stockTone(1), "low");
  assert.equal(stockTone(5), "low");
  assert.equal(stockTone(6), "in");
  assert.equal(stockTone(500), "in");
});

test("stockPill gives the tone and the text, and low stock can still be bought", () => {
  assert.deepEqual(stockPill(0), { tone: "out", inStock: false, text: "Out of stock" });
  assert.deepEqual(stockPill(3), { tone: "low", inStock: true, text: "Low stock" });
  assert.deepEqual(stockPill(40), { tone: "in", inStock: true, text: "In stock" });
});

test("stockPill never shows the count on the card, and agrees with stockStatus about what is in stock", () => {
  for (const quantity of [0, 1, 5, 6, 99]) {
    assert.equal(stockPill(quantity).inStock, stockStatus(quantity).inStock, String(quantity));
    assert.doesNotMatch(stockPill(quantity).text, /\d/);
  }
});

test("productImageUrls puts the cover first, drops repeats and unsafe URLs, and stops at the limit", () => {
  const urls = ["/a-1.jpg", "/a-2.jpg", "javascript:alert(1)", "/a-2.jpg", "/a-3.jpg", "/a-4.jpg"];
  assert.deepEqual(productImageUrls("/a-1.jpg", urls, 3, base),
    ["http://localhost:5173/a-1.jpg", "http://localhost:5173/a-2.jpg", "http://localhost:5173/a-3.jpg"]);
  assert.deepEqual(productImageUrls("/a-1.jpg", undefined, 4, base), ["http://localhost:5173/a-1.jpg"]);
  assert.deepEqual(productImageUrls(null, null, 4, base), []);
});
