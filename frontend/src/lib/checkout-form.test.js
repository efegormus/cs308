import test from "node:test";
import assert from "node:assert/strict";
import { passesChecksum, validateCard } from "./checkout-form.js";

const now = new Date(2026, 11, 9); // 9 Dec 2026
const good = { number: "4242424242424242", expiryMonth: "12", expiryYear: "2030", securityCode: "123" };

test("the documented test cards pass the checksum, a changed digit does not", () => {
  assert.equal(passesChecksum("4242424242424242"), true);
  assert.equal(passesChecksum("4000000000000002"), true);
  assert.equal(passesChecksum("4242424242424243"), false);
});

test("a valid card has no errors", () => {
  assert.deepEqual(validateCard(good, now), {});
  assert.deepEqual(validateCard({ ...good, expiryMonth: "12", expiryYear: "2026" }, now), {});
});

test("empty fields ask for each value, one message per field, in field order", () => {
  const errors = validateCard({ number: "", expiryMonth: "", expiryYear: "", securityCode: "" }, now);
  assert.deepEqual(errors, {
    number: "Enter the card number.", expiryMonth: "Enter the expiry month.",
    expiryYear: "Enter the expiry year.", securityCode: "Enter the security code."
  });
  assert.deepEqual(Object.keys(errors), ["number", "expiryMonth", "expiryYear", "securityCode"]);
});

test("a wrong card number, month, year or code says what is wrong", () => {
  assert.equal(validateCard({ ...good, number: "4242" }, now).number, "The card number is not valid.");
  assert.equal(validateCard({ ...good, number: "4242 4242 4242 4242" }, now).number, "The card number is not valid.");
  assert.equal(validateCard({ ...good, number: "4242424242424243" }, now).number, "The card number is not valid.");
  assert.equal(validateCard({ ...good, expiryMonth: "13" }, now).expiryMonth, "Enter a month from 1 to 12.");
  assert.equal(validateCard({ ...good, expiryYear: "2050" }, now).expiryYear, "Enter a year from 2026 to 2046.");
  assert.equal(validateCard({ ...good, expiryYear: "2025" }, now).expiryYear, "Enter a year from 2026 to 2046.");
  assert.equal(validateCard({ ...good, securityCode: "12" }, now).securityCode, "The security code has 3 or 4 digits.");
  assert.equal(validateCard({ ...good, securityCode: "12a" }, now).securityCode, "The security code has 3 or 4 digits.");
});

test("a card that expired earlier this year is rejected on the month", () => {
  assert.equal(validateCard({ ...good, expiryMonth: "11", expiryYear: "2026" }, now).expiryMonth, "This card has expired.");
  assert.equal(validateCard({ ...good, expiryMonth: "12", expiryYear: "2026" }, now).expiryMonth, undefined);
});
