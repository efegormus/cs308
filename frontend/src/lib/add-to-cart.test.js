import test from "node:test";
import assert from "node:assert/strict";
import {
  addToCartError, canStep, clampQuantity, maxAddQuantity, quantityLimitNote, quantityProblem, quantityToAdd, settledQuantityText, staffShoppingNote, stepQuantity,
  withCsrfRetry
} from "./add-to-cart.js";

test("maxAddQuantity is the stock, capped at 99, and 0 when there is nothing to add", () => {
  assert.equal(maxAddQuantity(5), 5);
  assert.equal(maxAddQuantity(500), 99);
  assert.equal(maxAddQuantity(0), 0);
  assert.equal(maxAddQuantity(-3), 0);
  assert.equal(maxAddQuantity(undefined), 0);
  assert.equal(maxAddQuantity(2.5), 0);
});

test("clampQuantity keeps the box between 1 and the maximum", () => {
  assert.equal(clampQuantity("3", 5), 3);
  assert.equal(clampQuantity("9", 5), 5);
  assert.equal(clampQuantity("0", 5), 1);
  assert.equal(clampQuantity("-2", 5), 1);
  assert.equal(clampQuantity("", 5), 1);
  assert.equal(clampQuantity("abc", 5), 1);
  assert.equal(clampQuantity("2.9", 5), 2);
});

test("quantityToAdd lets the box be empty while the customer types", () => {
  assert.equal(quantityToAdd("", 8), null);
  assert.equal(quantityToAdd("   ", 8), null);
  assert.equal(quantityToAdd(undefined, 8), null);
});

test("deleting the 1 and typing 5 adds 5, not 15 (SCRUM-163)", () => {
  // Stock 8: the box holds "1", Backspace leaves "", then the customer types "5".
  let text = "1";
  text = text.slice(0, -1);
  assert.equal(quantityToAdd(text, 8), null);
  text += "5";
  assert.equal(text, "5");
  assert.equal(quantityToAdd(text, 8), 5);
});

test("quantityToAdd keeps a typed amount between 1 and the maximum", () => {
  assert.equal(quantityToAdd("3", 8), 3);
  assert.equal(quantityToAdd("15", 8), 8);
  assert.equal(quantityToAdd("2.9", 8), null);
  assert.equal(quantityToAdd("1.5", 8), null);
  assert.equal(quantityToAdd("0", 8), null);
  assert.equal(quantityToAdd("-2", 8), null);
  assert.equal(quantityToAdd("abc", 8), null);
});

test("settledQuantityText puts a valid amount in the box when it loses focus", () => {
  assert.equal(settledQuantityText("", 8), "1");
  assert.equal(settledQuantityText("0", 8), "1");
  assert.equal(settledQuantityText("5", 8), "5");
  assert.equal(settledQuantityText("12", 8), "8");
  assert.equal(settledQuantityText(" 4 ", 8), "4");
});

// SCRUM-218: the box says what is wrong instead of only disabling the button.
test("quantityProblem names what is wrong with an unusable quantity", () => {
  for (const text of ["", "   ", undefined, null, "0", "-1", "-0.5", "abc", "NaN", "Infinity"])
    assert.equal(quantityProblem(text), "Enter a quantity of 1 or more.", String(text));
  for (const text of ["1.5", "2.9", " 3.1 "]) assert.equal(quantityProblem(text), "Enter a whole number.", text);
  for (const text of ["1", "8", "99", " 4 ", "1000"]) assert.equal(quantityProblem(text), null, text);
});

test("a fraction is refused, not turned into another amount, and it stays in the box when it loses focus", () => {
  assert.equal(quantityToAdd("1.5", 8), null);
  assert.equal(settledQuantityText("1.5", 8), "1.5");
  assert.equal(settledQuantityText(" 2.5 ", 8), "2.5");
  // The stepper starts from 1 when the box holds a fraction.
  assert.equal(stepQuantity("1.5", 1, 8), "2");
});

test("quantityLimitNote warns only when the amount is above the maximum", () => {
  assert.equal(quantityLimitNote("5", 8), null);
  assert.equal(quantityLimitNote("8", 8), null);
  assert.equal(quantityLimitNote("", 8), null);
  assert.match(quantityLimitNote("15", 8), /Only 8 available, so 8 will be added/);
});

test("addToCartError gives a fixed sentence per status", () => {
  assert.match(addToCartError(409), /stock/i);
  assert.match(addToCartError(404), /no longer available/i);
  assert.match(addToCartError(403), /Staff/);
  assert.match(addToCartError(500), /could not be added/i);
  assert.match(addToCartError(undefined), /could not be added/i);
});

function failure(status) {
  return Object.assign(new Error("failed"), { status });
}

test("withCsrfRetry sends once with the current token", async () => {
  const sent = [];
  const result = await withCsrfRetry(async token => { sent.push(token); return "cart"; },
    async () => "token-1", async () => assert.fail("no refresh needed"));
  assert.equal(result, "cart");
  assert.deepEqual(sent, ["token-1"]);
});

test("withCsrfRetry gets a new token after a 400 and tries once more", async () => {
  let token = "old";
  const sent = [];
  const result = await withCsrfRetry(async value => {
    sent.push(value);
    if (value === "old") throw failure(400);
    return "cart";
  }, async () => token, async () => { token = "new"; });
  assert.equal(result, "cart");
  assert.deepEqual(sent, ["old", "new"]);
});

test("withCsrfRetry throws a second 400 and never retries other failures", async () => {
  let refreshes = 0;
  await assert.rejects(withCsrfRetry(async () => { throw failure(400); }, async () => "t", async () => { refreshes += 1; }),
    error => error.status === 400);
  assert.equal(refreshes, 1);
  let calls = 0;
  await assert.rejects(withCsrfRetry(async () => { calls += 1; throw failure(409); }, async () => "t",
    async () => assert.fail("no refresh for 409")), error => error.status === 409);
  assert.equal(calls, 1);
});

// SCRUM-185: the − and + of the quantity pill.
test("stepQuantity moves one step from the typed amount and stays between 1 and max", () => {
  assert.equal(stepQuantity("1", 1, 5), "2");
  assert.equal(stepQuantity("5", 1, 5), "5");
  assert.equal(stepQuantity("2", -1, 5), "1");
  assert.equal(stepQuantity("1", -1, 5), "1");
  assert.equal(stepQuantity("", 1, 5), "2", "an empty box counts as 1");
  assert.equal(stepQuantity("abc", -1, 5), "1");
  assert.equal(stepQuantity("9", -1, 5), "4", "a typed amount over the stock steps down from the stock");
  assert.equal(stepQuantity("3", 1, 1), "1");
});

test("canStep disables − at 1 and + at max", () => {
  assert.equal(canStep("1", -1, 5), false);
  assert.equal(canStep("1", 1, 5), true);
  assert.equal(canStep("5", 1, 5), false);
  assert.equal(canStep("5", -1, 5), true);
  assert.equal(canStep("1", 1, 1), false);
  assert.equal(canStep("1", 1, 0), false, "nothing to add");
  assert.equal(canStep("", -1, 5), false);
  assert.equal(canStep("", 1, 5), true);
});

test("staffShoppingNote explains that staff cannot shop and leaves guests and customers alone (SCRUM-224)", () => {
  assert.equal(staffShoppingNote(null), null);
  assert.equal(staffShoppingNote(undefined), null);
  assert.equal(staffShoppingNote("Customer"), null);
  for (const role of ["ProductManager", "SalesManager", "SupportAgent"])
    assert.equal(staffShoppingNote(role), "Staff accounts can't shop. Sign in with a customer account to buy.");
});
