import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrderStatusBadge, OrderStepper } from "./OrderStatus.js";
import { EmptyState, SkeletonState } from "./RequestStates.js";

const render = (component, props, children) => renderToStaticMarkup(createElement(component, props, children));

test("the badge shows the status text with a decorative icon and its tone class", () => {
  const html = render(OrderStatusBadge, { status: "Cancelled" });
  assert.match(html, /class="order-status-badge order-status-badge--danger"/);
  assert.match(html, /<span class="order-status-icon" aria-hidden="true">✕<\/span>Cancelled/);
  assert.match(render(OrderStatusBadge, { status: "InTransit" }), /order-status-badge--progress.*In transit/);
  assert.match(render(OrderStatusBadge, { status: "Delivered" }), /order-status-badge--success.*Delivered/);
});

test("an unknown status has no icon element", () => {
  const html = render(OrderStatusBadge, { status: "Strange" });
  assert.doesNotMatch(html, /order-status-icon/);
  assert.match(html, /Strange/);
});

test("the step line marks done, current and coming steps and the current one for screen readers", () => {
  const html = render(OrderStepper, { status: "InTransit" });
  assert.match(html, /<ol class="order-stepper" aria-label="Order progress">/);
  assert.match(html, /order-stepper-step--done">Processing/);
  assert.match(html, /order-stepper-step--current" aria-current="step">In transit/);
  assert.match(html, /order-stepper-step--todo">Delivered/);
  assert.equal((html.match(/aria-current/g) ?? []).length, 1);
});

test("a cancelled or returned order has no step line", () => {
  assert.equal(render(OrderStepper, { status: "Cancelled" }), "");
  assert.equal(render(OrderStepper, { status: "Returned" }), "");
});

test("the skeleton announces its label politely and hides the grey bars from screen readers", () => {
  const html = render(SkeletonState, { label: "Loading your orders…", rows: 3 });
  assert.match(html, /role="status"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /skeleton-rows" aria-hidden="true"/);
  assert.equal((html.match(/class="skeleton-row"/g) ?? []).length, 3);
  assert.match(html, /Loading your orders/);
});

test("the empty state has a title, an optional line and an optional action", () => {
  const html = renderToStaticMarkup(createElement(EmptyState, { title: "No orders yet", action: createElement("a", { href: "/products" }, "Browse products") }, "Help text"));
  assert.match(html, /role="status"/);
  assert.match(html, /empty-title">No orders yet/);
  assert.match(html, /empty-text">Help text/);
  assert.match(html, /<a href="\/products">Browse products<\/a>/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(EmptyState, { title: "Nothing" })), /empty-text/);
});

test("the empty state shows a decorative icon only when it is given one (SCRUM-181)", () => {
  const withIcon = renderToStaticMarkup(createElement(EmptyState, { icon: "♡", title: "Your wishlist is empty" }));
  assert.match(withIcon, /<span class="empty-icon" aria-hidden="true">♡<\/span><p class="empty-title">Your wishlist is empty/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(EmptyState, { title: "No orders yet" })), /empty-icon/);
});
