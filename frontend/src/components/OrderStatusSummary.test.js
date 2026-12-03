import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { OrderStatusSummary } from "./OrderStatusSummary.js";

const render = props => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(OrderStatusSummary, props)));
const orders = ["Processing", "Processing", "InTransit", "Delivered", "Cancelled"].map((status, i) => ({ orderId: i + 1, status }));

test("one tile per status, in order, each a link to the order list with its count", () => {
  const html = render({ orders });
  assert.match(html, /<section class="status-summary" aria-label="Orders by status">/);
  const tiles = [...html.matchAll(/<a class="status-tile" href="\/orders"[^>]*>(.*?)<\/a>/g)].map(match => match[1]);
  assert.equal(tiles.length, 4);
  assert.match(tiles[0], /Processing.*status-tile-count">2<.*>orders</);
  assert.match(tiles[1], /In transit.*status-tile-count">1<.*>order</);
  assert.match(tiles[2], /Delivered.*status-tile-count">1</);
  assert.match(tiles[3], /Cancelled.*status-tile-count">1</);
});

test("a status without orders shows 0 orders", () => {
  assert.match(render({ orders: [{ orderId: 1, status: "Delivered" }] }), /Processing.*status-tile-count">0<.*>orders</);
});

test("the note about the latest orders appears only when more orders exist", () => {
  assert.doesNotMatch(render({ orders }), /status-summary-note/);
  assert.match(render({ orders, hasMore: true }), /status-summary-note">Counted from your latest 5 orders\./);
});
