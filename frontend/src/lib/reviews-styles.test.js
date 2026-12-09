import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// SCRUM-137: the reviews section follows the light/dark theme, so reviews.css may only use design-system tokens.
const css = readFileSync(new URL("../styles/reviews.css", import.meta.url), "utf8");

test("reviews.css has no fixed colors", () => {
  assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:white|black)\b(?!-)/g) ?? [], []);
});
test("comments and the form are cards that use the theme surface", () => {
  assert.match(css, /\.review-comment \{[^}]*background: var\(--surface\)/);
  assert.match(css, /\.review-form \{[^}]*background: var\(--surface\)/);
});
// SCRUM-134: the comment textarea is the shared Input, which takes its colors, border and focus ring from the theme
// (ui/Input.css), so reviews.css does not style it. SCRUM-185: the rating is five real radio buttons drawn as stars.
test("the comment is the shared Input and the rating a radio group of stars", () => {
  const reviews = readFileSync(new URL("../components/ProductReviews.jsx", import.meta.url), "utf8");
  assert.match(reviews, /<Input multiline label="Comment \(optional\)" id="review-comment"/);
  assert.match(reviews, /<fieldset className="star-input" role="radiogroup"/);
  assert.match(reviews, /<input type="radio" name=\{name\}/);
  assert.match(reviews, /aria-label=\{`\$\{star\} \$\{star === 1 \? "star" : "stars"\}, \$\{ratingWord\(star\)\}`\}/);
  assert.doesNotMatch(reviews, /<select|<textarea/);
  assert.doesNotMatch(css, /\.review-form (select|textarea)/);
});

test("spacing, corners and type come from the tokens, without fallbacks", () => {
  assert.doesNotMatch(css, /\d*\.?\d+rem|var\(--[\w-]+, /);
  assert.match(css, /\.review-status \{[^}]*font: var\(--type-badge\)/);
  assert.match(css, /\.product-reviews h2 \{[^}]*font: var\(--type-heading-md\); \}/);
});
test("the submit button is full width on phones", () => {
  assert.match(css, /max-width: 480px\) \{ \.review-submit \{ width: 100%/);
});
