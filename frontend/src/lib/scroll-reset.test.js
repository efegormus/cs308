import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldResetScroll } from "./scroll-reset.js";

const at = (pathname, extra = {}) => ({ pathname, search: "", hash: "", ...extra });

test("a link or redirect to another path starts the new page at the top", () => {
  assert.equal(shouldResetScroll({ previous: at("/order-confirmation"), next: at("/products"), navigationType: "PUSH" }), true);
  assert.equal(shouldResetScroll({ previous: at("/login"), next: at("/dashboard"), navigationType: "REPLACE" }), true);
  assert.equal(shouldResetScroll({ previous: at("/manage/stock"), next: at("/manage/catalog"), navigationType: "PUSH" }), true);
});

test("the first render, Back/Forward, an anchor link and a query-only change keep the position", () => {
  assert.equal(shouldResetScroll({ previous: null, next: at("/products"), navigationType: "POP" }), false);
  assert.equal(shouldResetScroll({ previous: at("/products"), next: at("/cart"), navigationType: "POP" }), false);
  assert.equal(shouldResetScroll({ previous: at("/products"), next: at("/products", { hash: "#phones" }), navigationType: "PUSH" }), false);
  assert.equal(shouldResetScroll({ previous: at("/cart"), next: at("/product", { hash: "#reviews" }), navigationType: "PUSH" }), false);
  assert.equal(shouldResetScroll({ previous: at("/products"), next: at("/products", { search: "?categoryId=3" }), navigationType: "PUSH" }), false);
  assert.equal(shouldResetScroll({}), false);
});

test("the app mounts the scroll reset once, inside the router and before the routes", () => {
  const app = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(app, /import ScrollReset from "\.\/components\/ScrollReset\.jsx";/);
  assert.match(app, /<BrowserRouter>\s*<ScrollReset \/>\s*<Routes>/);
  const component = readFileSync(new URL("../components/ScrollReset.jsx", import.meta.url), "utf8");
  assert.match(component, /window\.scrollTo\(0, 0\)/);
  assert.match(component, /shouldResetScroll\(/);
});
