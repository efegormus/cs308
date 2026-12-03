// Numbers for the cart order summary (SCRUM-182). Prices come from GET /api/cart; nothing is sent back.
import { hasDiscount } from "./pricing.js";

const cents = value => Math.round(value * 100);

// What the lines would cost at list price: the price before any discount.
export function cartListTotal(items = []) {
  return items.reduce((sum, line) => sum + cents(hasDiscount(line.unitPrice, line.listUnitPrice) ? line.listUnitPrice : line.unitPrice) * line.quantity, 0) / 100;
}

// What the shopper saves in total, 0 when nothing is discounted.
export function cartSavings(items = []) {
  return items.reduce((sum, line) => sum + (hasDiscount(line.unitPrice, line.listUnitPrice)
    ? (cents(line.listUnitPrice) - cents(line.unitPrice)) * line.quantity : 0), 0) / 100;
}
