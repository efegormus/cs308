export function hasDiscount(price, listPrice) {
  return Number.isFinite(price) && price >= 0 && Number.isFinite(listPrice) && listPrice > price;
}

/** The discount as a whole percent for the badge ("-20%"), or null when there is no discount or it rounds to 0. */
export function discountPercent(price, listPrice) {
  if (!hasDiscount(price, listPrice)) return null;
  const percent = Math.round((1 - price / listPrice) * 100);
  return percent >= 1 ? percent : null;
}
