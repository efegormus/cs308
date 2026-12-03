// The order status summary of the customer dashboard (SCRUM-179): how many of the loaded orders are in each status.
export const SUMMARY_STATUSES = Object.freeze(["Processing", "InTransit", "Delivered", "Cancelled"]);

/** The number of orders per summary status; every summary status is present, a status that is not counted is 0. */
export function statusCounts(orders) {
  const counts = Object.fromEntries(SUMMARY_STATUSES.map(status => [status, 0]));
  for (const order of orders) if (Object.hasOwn(counts, order.status)) counts[order.status] += 1;
  return counts;
}
