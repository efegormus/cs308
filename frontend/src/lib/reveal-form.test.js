import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { revealForm } from "./reveal-form.js";

function fakeForm({ field = true } = {}) {
  const calls = { scroll: null, focus: null, selector: null };
  const input = { focus: options => { calls.focus = options; } };
  return { calls, form: {
    scrollIntoView: options => { calls.scroll = options; },
    querySelector: selector => { calls.selector = selector; return field ? input : null; }
  } };
}

test("the form is scrolled so its top is visible and its first enabled field gets the focus", () => {
  const { form, calls } = fakeForm();
  assert.equal(revealForm(form), true);
  assert.deepEqual(calls.scroll, { block: "start" });
  assert.deepEqual(calls.focus, { preventScroll: true });
  assert.match(calls.selector, /input:not\(\[disabled\]\)/);
  assert.match(calls.selector, /select:not\(\[disabled\]\)/);
  assert.match(calls.selector, /textarea:not\(\[disabled\]\)/);
});

test("a missing form or a form without fields does nothing and does not throw", () => {
  assert.equal(revealForm(null), false);
  assert.equal(revealForm(undefined), false);
  assert.equal(revealForm({}), false);
  const { form, calls } = fakeForm({ field: false });
  assert.equal(revealForm(form), true);
  assert.equal(calls.focus, null);
});

test("the Edit buttons of both catalog forms reveal their own form (category and product)", () => {
  const source = readFileSync(new URL("../components/admin/CatalogManagement.jsx", import.meta.url), "utf8");
  assert.match(source, /<form id="catalog-category-form"/);
  assert.match(source, /<form id="catalog-product-form"/);
  const category = source.slice(source.indexOf("function startEditCategory"), source.indexOf("function resetCategoryForm"));
  const product = source.slice(source.indexOf("function startEditProduct"), source.indexOf("function resetProductForm"));
  assert.match(category, /revealForm\(document\.getElementById\("catalog-category-form"\)\)/);
  assert.match(product, /revealForm\(document\.getElementById\("catalog-product-form"\)\)/);
});
