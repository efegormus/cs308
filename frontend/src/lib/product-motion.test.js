import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteFadeStartPercent, PRODUCT_MOTION, productMotionVars } from "./product-motion.js";

// SCRUM-185: the product page's timings live in one place.
test("the flights take about 0.8 s and the guest note about 3.6 s", () => {
  assert.equal(PRODUCT_MOTION.heartFlight, 800);
  assert.equal(PRODUCT_MOTION.cartFlight, 850);
  assert.equal(PRODUCT_MOTION.noteLife, 3600);
  assert.ok(PRODUCT_MOTION.noteFade < PRODUCT_MOTION.noteLife);
});

test("productMotionVars passes the timings to CSS in milliseconds", () => {
  const vars = productMotionVars();
  assert.equal(vars["--product-note-life"], "3600ms");
  assert.equal(vars["--product-bar-grow"], `${PRODUCT_MOTION.barGrow}ms`);
  for (const value of Object.values(vars)) assert.match(value, /^\d+ms$/);
});

test("the note's fade keyframe starts where noteFade says", () => {
  const css = readFileSync(new URL("../styles/product-detail.css", import.meta.url), "utf8");
  assert.equal(noteFadeStartPercent(), 75);
  assert.match(css, new RegExp(`@keyframes product-note-life \{ 0%, ${noteFadeStartPercent()}% \{ opacity: 1; \}`));
  // Every custom property the stylesheets use is set by productMotionVars.
  const used = ["product-detail", "reviews", "add-to-cart"]
    .flatMap(name => readFileSync(new URL(`../styles/${name}.css`, import.meta.url), "utf8").match(/--product-[\w-]+/g) ?? []);
  for (const name of used) assert.ok(name in productMotionVars(), name);
});
