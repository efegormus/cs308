// After a product is removed from the wishlist, the focus must not fall back to the page (SCRUM-220). It goes to the Remove
// button of the card that took the removed card's place, or of the new last card when the last one was removed, and to the
// page heading when the list is now empty. Returns the index of the card to focus, or -1 for the heading.
export function focusIndexAfterRemoval(remaining, removedIndex) {
  if (!Number.isInteger(remaining) || remaining < 1) return -1;
  if (!Number.isInteger(removedIndex) || removedIndex < 0) return 0;
  return Math.min(removedIndex, remaining - 1);
}
