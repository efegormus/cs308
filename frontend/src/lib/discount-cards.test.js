import test from "node:test";
import assert from "node:assert/strict";
import { cancelDialogText, discountSummary, discountTiming, replaceDiscount, splitDiscounts } from "./discount-cards.js";

const discount = (id, status, startsAt, endsAt, productIds = [1]) => ({
  id, name: `Discount ${id}`, rate: 0.1, status, startsAt, endsAt, cancelledAt: status === "Cancelled" ? endsAt : null, productIds
});
const now = new Date("2026-12-04T12:00:00Z");
const list = [
  discount(6, "Scheduled", "2026-12-15T00:00:00Z", "2026-12-31T00:00:00Z"),
  discount(5, "Active", "2026-11-20T00:00:00Z", "2026-12-20T00:00:00Z", [1, 2, 3, 4, 5, 6]),
  discount(4, "Active", "2026-12-01T00:00:00Z", "2026-12-07T00:00:00Z"),
  discount(3, "Expired", "2026-11-24T00:00:00Z", "2026-11-30T00:00:00Z"),
  discount(2, "Scheduled", "2026-12-10T00:00:00Z", "2026-12-12T00:00:00Z"),
  discount(1, "Cancelled", "2026-11-01T00:00:00Z", "2026-11-20T00:00:00Z")
];

test("running discounts come first, ending soonest; then scheduled, starting soonest; the rest is history", () => {
  const { live, history } = splitDiscounts(list);
  assert.deepEqual(live.map(item => item.id), [4, 5, 2, 6]);
  assert.deepEqual(history.map(item => item.id), [3, 1]);
});

test("the summary counts running and scheduled discounts", () => {
  assert.equal(discountSummary(list), "2 running · 2 scheduled");
  assert.equal(discountSummary([]), "0 running · 0 scheduled");
});

test("a running discount shows its progress, a today marker and whole days left", () => {
  const timing = discountTiming(list[1], now);
  assert.equal(timing.marker, true);
  assert.equal(timing.label, "16 days left");
  assert.equal(Math.round(timing.progress), 48); // 14.5 of 30 days
  assert.equal(discountTiming(discount(9, "Active", "2026-12-01T00:00:00Z", "2026-12-05T12:00:00Z"), now).label, "1 day left");
  assert.equal(discountTiming(discount(9, "Active", "2026-12-01T00:00:00Z", "2026-12-04T20:00:00Z"), now).label, "Less than a day left");
  assert.deepEqual(discountTiming(discount(9, "Active", "2026-12-01T00:00:00Z", "2026-12-04T11:00:00Z"), now),
    { progress: 100, marker: false, label: "Ended" });
});

test("a scheduled discount has no marker and says when it starts", () => {
  assert.deepEqual(discountTiming(list[0], now), { progress: 0, marker: false, label: "Starts in 11 days" });
  assert.equal(discountTiming(discount(9, "Scheduled", "2026-12-05T06:00:00Z", "2026-12-09T00:00:00Z"), now).label, "Starts within a day");
  assert.equal(discountTiming(discount(9, "Scheduled", "2026-12-05T13:00:00Z", "2026-12-09T00:00:00Z"), now).label, "Starts in 2 days");
});

test("the cancel text uses the agreed wording, singular and plural", () => {
  assert.deepEqual(cancelDialogText(list[1]), {
    title: "Cancel “Discount 5”?",
    body: "6 products lose this discount now. Carts and checkout use the new price at once; a product that is also in another running discount keeps that one. This can't be undone."
  });
  assert.match(cancelDialogText(list[2]).body, /^1 product loses this discount now\./);
});

test("a changed discount replaces the old one in place", () => {
  const cancelled = { ...list[1], status: "Cancelled" };
  const next = replaceDiscount(list, cancelled);
  assert.equal(next[1].status, "Cancelled");
  assert.equal(next.length, list.length);
  assert.deepEqual(splitDiscounts(next).history.map(item => item.id), [5, 3, 1]);
});
