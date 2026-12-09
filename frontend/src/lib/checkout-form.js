// Field-level checks for the mock payment form, in English, matching what MockPaymentGateway accepts (SCRUM-206).
// The form uses noValidate so these messages appear next to the fields instead of the browser's own bubbles.

/** Luhn checksum, the same test the payment gateway applies to the card number. */
export function passesChecksum(number) {
  let sum = 0;
  let twice = false;
  for (let index = number.length - 1; index >= 0; index--) {
    let digit = Number(number[index]);
    if (twice) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
    twice = !twice;
  }
  return sum % 10 === 0;
}

/** values are the raw strings from the form. Returns { number?, expiryMonth?, expiryYear?, securityCode? } with one
 * message per invalid field, in the order the fields appear (so the first key is the field to focus). */
export function validateCard(values, now = new Date()) {
  const errors = {};
  const number = (values.number ?? "").trim();
  if (number === "") errors.number = "Enter the card number.";
  else if (!/^\d{13,19}$/.test(number) || !passesChecksum(number)) errors.number = "The card number is not valid.";

  const year = now.getFullYear();
  const month = (values.expiryMonth ?? "").trim();
  const expiryYear = (values.expiryYear ?? "").trim();
  const monthOk = /^\d{1,2}$/.test(month) && Number(month) >= 1 && Number(month) <= 12;
  const yearOk = /^\d{4}$/.test(expiryYear) && Number(expiryYear) >= year && Number(expiryYear) <= year + 20;
  if (month === "") errors.expiryMonth = "Enter the expiry month.";
  else if (!monthOk) errors.expiryMonth = "Enter a month from 1 to 12.";
  if (expiryYear === "") errors.expiryYear = "Enter the expiry year.";
  else if (!yearOk) errors.expiryYear = `Enter a year from ${year} to ${year + 20}.`;
  if (monthOk && yearOk && Number(expiryYear) === year && Number(month) < now.getMonth() + 1) {
    errors.expiryMonth = "This card has expired.";
  }

  const code = values.securityCode ?? "";
  if (code === "") errors.securityCode = "Enter the security code.";
  else if (!/^\d{3,4}$/.test(code)) errors.securityCode = "The security code has 3 or 4 digits.";
  return errors;
}
