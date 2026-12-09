// The wishlist heart's states (SCRUM-184), shared by the product page's heart and the product card's heart.

/**
 * Who is pressing the heart: "pending" until the account is known, "guest" (the heart shows the login note),
 * "customer" (it saves and removes) or "staff" (the card has no heart; the product page shows a sentence instead).
 */
export function heartRole(account, authReady) {
  if (!authReady) return "pending";
  if (!account) return "guest";
  return account.role === "Customer" ? "customer" : "staff";
}

/** The heart cannot be pressed while the account is unknown, while a customer's saved state loads, or while busy. */
export function heartDisabled({ role, saved, busy }) {
  return role === "pending" || (role === "customer" && saved === null) || Boolean(busy);
}

/** The card heart's name says the product and what a press does. */
export function heartLabel(productName, saved) {
  return saved ? `Remove ${productName} from wishlist` : `Save ${productName} to wishlist`;
}

/** The text of a failed save or remove, by the HTTP status (401 also ends the session). */
export function wishlistErrorText(status) {
  if (status === 401) return "Your session expired. Log in again to save this product.";
  if (status === 403) return "A customer account is required to use a wishlist.";
  return "We couldn't update your wishlist. Please try again.";
}
