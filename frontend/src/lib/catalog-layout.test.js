import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../styles/admin.css", import.meta.url), "utf8");
const source = readFileSync(new URL("../components/admin/CatalogManagement.jsx", import.meta.url), "utf8");

test("the Products section of the catalog screen has room above it, below the category form", () => {
  assert.match(source, /<section aria-labelledby="catalog-products">/);
  assert.match(css, /\.admin-section section\[aria-labelledby="catalog-products"\] \{ margin-top: var\(--space-xl\); \}/);
});
