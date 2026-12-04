// Logic of the sales manager's Discounts screen and the Overview's discount list (SCRUM-172). Pure, so Node can test
// it. Statuses come from the server (docs/sales-pricing-api.md); this only arranges and words them.
import { plural } from "./admin-format.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const LIVE = ["Active", "Scheduled"];

/**
 * Running and scheduled discounts become cards: running first, ending soonest first, then scheduled, starting soonest
 * first. Expired and cancelled ones are the history, in the order loaded (newest first).
 */
export function splitDiscounts(discounts) {
  const live = discounts.filter(discount => LIVE.includes(discount.status));
  const time = (discount, key) => Date.parse(discount[key]);
  const running = live.filter(discount => discount.status === "Active").sort((a, b) => time(a, "endsAt") - time(b, "endsAt"));
  const scheduled = live.filter(discount => discount.status === "Scheduled").sort((a, b) => time(a, "startsAt") - time(b, "startsAt"));
  return { live: [...running, ...scheduled], history: discounts.filter(discount => !LIVE.includes(discount.status)) };
}

/** "2 running · 1 scheduled" */
export function discountSummary(discounts) {
  const count = status => discounts.filter(discount => discount.status === status).length;
  return `${count("Active")} running · ${count("Scheduled")} scheduled`;
}

/**
 * Where a discount stands at `now`: progress through its period in percent (0 to 100), whether to mark today on the
 * bar (running ones only) and the line under it: "9 days left", "Less than a day left", "Starts in 11 days",
 * "Starts within a day". Days are whole days rounded up.
 */
export function discountTiming(discount, now = new Date()) {
  const start = Date.parse(discount.startsAt);
  const end = Date.parse(discount.endsAt);
  const at = now.getTime();
  if (discount.status === "Scheduled" || at < start) {
    const until = start - at;
    return { progress: 0, marker: false, label: until < DAY_MS ? "Starts within a day" : `Starts in ${plural(Math.ceil(until / DAY_MS), "day")}` };
  }
  const left = end - at;
  const progress = end > start ? Math.min(100, Math.max(0, ((at - start) / (end - start)) * 100)) : 100;
  if (left <= 0) return { progress: 100, marker: false, label: "Ended" };
  return { progress, marker: true, label: left < DAY_MS ? "Less than a day left" : `${plural(Math.ceil(left / DAY_MS), "day")} left` };
}

/** The cancel confirmation, worded for the number of products (the backend recomputes prices on every request). */
export function cancelDialogText(discount) {
  const count = discount.productIds.length;
  return {
    title: `Cancel “${discount.name}”?`,
    body: `${plural(count, "product")} ${count === 1 ? "loses" : "lose"} this discount now. Carts and checkout use the new price at once; `
      + "a product that is also in another running discount keeps that one. This can't be undone."
  };
}

/** Puts a changed discount in place of the old one (by id), keeping the order. */
export function replaceDiscount(discounts, updated) {
  return discounts.map(discount => discount.id === updated.id ? updated : discount);
}
