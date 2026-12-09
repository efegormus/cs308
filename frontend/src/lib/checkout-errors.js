// Why a checkout request failed, and what to tell the shopper (SCRUM-206).
// The API explains a 409 (or a 400 for the card) only in a ProblemDetails title. The title is compared here and never
// shown: the messages below are owned by the frontend, so server text can change without leaking into the page.

// The checkout's 409 for a legacy account without tax ID or address (CheckoutService.ValidateCustomer, SCRUM-103).
export const PROFILE_INCOMPLETE_TITLE = "Complete your customer profile before checkout.";

const conflictReasons = new Map([
  [PROFILE_INCOMPLETE_TITLE, "profile-incomplete"],
  ["Your cart is empty. Add products before checkout.", "cart-empty"],
  ["This cart has already been checked out.", "already-placed"],
  ["Your cart, profile or prices changed. Review the updated checkout.", "prices-changed"],
  ["Stock changed. Review your cart before trying again.", "stock-changed"],
  ["Some products are unavailable or exceed stock. Update your cart before checkout.", "stock-changed"],
  ["Your carts need to be merged before checkout.", "cart-review"],
  ["Use a cart with 1 to 100 product lines.", "cart-review"],
  ["The cart total exceeds the supported purchase limit.", "cart-review"],
  ["This retry key belongs to a different checkout.", "checkout-changed"],
  ["The order changed. Reload before trying again.", "checkout-changed"]
]);
const badRequestReasons = new Map([["Enter valid mock payment details.", "card-invalid"]]);

const messages = {
  "cart-empty": "Your cart is empty.",
  "already-placed": "This order was already placed.",
  "prices-changed": "A price in your cart changed. Review your cart.",
  "stock-changed": "Some products are no longer available in the quantity you chose. Review your cart.",
  "cart-review": "Your cart needs a change before checkout. Review your cart.",
  "checkout-changed": "This checkout is out of date. Reload checkout and try again.",
  "card-invalid": "Check your card details and try again."
};

/** The reason code for a known checkout problem title, or null (an unknown title keeps the generic message). */
export function checkoutReason(status, title) {
  if (typeof title !== "string") return null;
  const reasons = status === 409 ? conflictReasons : status === 400 ? badRequestReasons : null;
  return reasons?.get(title) ?? null;
}

/** The sentence to show for a failure carrying a reason, or null to fall back to the generic message for its status. */
export function checkoutMessage(failure) {
  return Object.hasOwn(messages, failure?.reason) ? messages[failure.reason] : null;
}

/** Where a 409 failure sends the shopper: an order that is already placed is in the orders list, the rest need the cart. */
export function checkoutNextStep(failure) {
  if (failure?.status !== 409) return null;
  return failure.reason === "already-placed" ? { to: "/orders", label: "View your orders" } : { to: "/cart", label: "Review your cart" };
}
