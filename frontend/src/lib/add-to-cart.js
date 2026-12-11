import { MAX_LINE_QUANTITY } from "./cart-api.js";
import { canUseCart } from "./role-routes.js";

// The most units the product page offers in one click: what is in stock, but never more than the API accepts.
export function maxAddQuantity(stockQuantity) {
  if (!Number.isInteger(stockQuantity) || stockQuantity < 1) return 0;
  return Math.min(stockQuantity, MAX_LINE_QUANTITY);
}

// Turns whatever the quantity box holds into a whole number between 1 and max (1 when it is empty or not a number).
export function clampQuantity(value, max) {
  const number = Math.trunc(Number(value));
  if (!Number.isFinite(number) || number < 1) return 1;
  return Math.min(number, Math.max(max, 1));
}

// What "Add to cart" sends for the text in the quantity box while the customer types (SCRUM-163): a whole number
// between 1 and max, or null when the box is empty or holds nothing above 0 yet. The box keeps the raw text, so the
// customer can delete the 1 and type another amount.
export function quantityToAdd(text, max) {
  if (quantityProblem(text) !== null) return null;
  return Math.min(Number(String(text).trim()), Math.max(max, 1));
}

// Why the quantity box cannot be added yet (SCRUM-218), or null when it holds a whole number of 1 or more. An empty
// box, 0 and a negative number are "1 or more"; 1.5 is refused instead of being cut to 1.
export function quantityProblem(text) {
  const value = String(text ?? "").trim();
  const number = value === "" ? NaN : Number(value);
  if (!Number.isFinite(number) || number < 1) return "Enter a quantity of 1 or more.";
  if (!Number.isInteger(number)) return "Enter a whole number.";
  return null;
}

// The text the quantity box shows once it loses focus: the amount that would be added, or 1 when it is empty or below 1.
// A fraction such as 1.5 stays as typed, with its message, so it is never turned into another amount unseen.
export function settledQuantityText(text, max) {
  if (quantityProblem(text) === "Enter a whole number.") return String(text).trim();
  return String(quantityToAdd(text, max) ?? 1);
}

// A note under the box when the typed amount is more than can be added, or null when the amount fits.
export function quantityLimitNote(text, max) {
  const number = Math.trunc(Number(String(text ?? "").trim()));
  if (!Number.isFinite(number) || number <= max) return null;
  return `Only ${max} available, so ${max} will be added.`;
}

// Runs send(token) with the current CSRF token. A token from before a login or logout is refused with 400: then it
// gets a new token and tries once more. Any other failure, or a second 400, is thrown to the caller.
export async function withCsrfRetry(send, csrfToken, refreshCsrf) {
  try {
    return await send(await csrfToken());
  } catch (failure) {
    if (failure?.status !== 400) throw failure;
    await refreshCsrf();
    return send(await csrfToken());
  }
}

// SCRUM-224: staff accounts have no cart, so the product page shows this note in place of the quantity box and
// "Add to cart". Guests and customers get null and keep the box. role is null for a guest.
export function staffShoppingNote(role) {
  return canUseCart(role) ? null : "Staff accounts can't shop. Sign in with a customer account to buy.";
}

// A short sentence for a failed "Add to cart", by HTTP status. Nothing from the server body is shown.
export function addToCartError(status) {
  if (status === 403) return "Staff accounts cannot shop. Please use a customer account.";
  if (status === 404) return "This product is no longer available.";
  if (status === 409) return "Not enough stock for that amount, or your cart is full. Check your cart and try again.";
  if (status === 400) return "Your session expired. Please try again.";
  return "The product could not be added. Please try again.";
}

// SCRUM-185: the − and + of the quantity pill. stepQuantity gives the text after one step from what the box holds
// (an empty or unreadable box counts as 1), kept between 1 and max. canStep says whether that step changes anything,
// so a button at the limit is disabled.
export function stepQuantity(text, delta, max) {
  const current = quantityToAdd(text, max) ?? 1;
  return String(Math.min(Math.max(current + delta, 1), Math.max(max, 1)));
}

export function canStep(text, delta, max) {
  return max > 0 && stepQuantity(text, delta, max) !== String(quantityToAdd(text, max) ?? 1);
}
