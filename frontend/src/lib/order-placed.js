// The checkout sends the customer to the order page with this state, so "Thank you, your order is placed." shows right after
// the purchase and not when an old order is opened from "View details" (SCRUM-219). The router keeps the state of an entry
// in the browser history, so a reload of that page still shows it.
export const JUST_PLACED = Object.freeze({ justPlaced: true });

/** Whether the order page was opened by the checkout (location.state of the page). */
export function isJustPlaced(state) {
  return state?.justPlaced === true;
}
