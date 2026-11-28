import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// SCRUM-165 PR 3: the header search changes the results only on submit, has a × button, and /products shows a search
// results heading. The behaviour itself is in catalog-query.js (searchFieldReducer, searchSubmitPath), tested there.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const strip = text => text.replace(/\/\*[\s\S]*?\*\//g, "");

test("the header navigates only on submit or clear, through the search reducer", () => {
  const header = read("components/Header.jsx");
  assert.match(header, /useReducer\(searchFieldReducer, \{ draft: "", submitted: "" \}\)/);
  assert.match(header, /onChange=\{value => dispatchSearch\(\{ type: "type", value \}\)\}/);
  assert.match(header, /dispatchSearch\(\{ type: "submit" \}\);\s*navigate\(searchSubmitPath\(searchField\.draft\)\);/);
  assert.match(header, /removeCatalogParams\(params, \["search"\]\)/);
  // Typing never navigates: the only navigate calls are in the logout, submit and clear handlers.
  assert.equal((header.match(/navigate\(/g) ?? []).length, 3);
});

test("the × button is a 44px button shown only with text, and the browser's own clear button is hidden", () => {
  const search = read("components/HeaderSearch.jsx");
  assert.match(search, /\{value !== "" && \(\s*<button type="button" className="site-search-clear" aria-label="Clear search" onClick=\{clear\}>/);
  assert.match(search, /onClear\?\.\(\);\s*inputRef\.current\?\.focus\(\);/);
  // The hint and Ctrl+K stay.
  assert.match(search, /aria-keyshortcuts="Control\+K Meta\+K"/);
  assert.match(search, /className="site-search-hint" aria-hidden="true"/);
  const css = strip(read("styles/site-header.css"));
  assert.match(css, /\.site-search-clear \{[^}]*width: var\(--touch-target\); height: var\(--touch-target\)/);
  assert.match(css, /::-webkit-search-cancel-button \{ -webkit-appearance: none; appearance: none; \}/);
  assert.match(css, /\.site-search\.has-text \.ui-input \{ padding-right: var\(--touch-target\); \}/);
});

test("a search shows the bold quoted query, then 'search results' in normal weight", () => {
  const page = read("pages/ProductsPage.jsx");
  assert.match(page, /<h1 className="catalog-search-title"><strong>“\{heading\.query\}”<\/strong> search results<\/h1>/);
  assert.match(page, /status === "ready" && searching\) message = sections\.length > 0 \? heading\.results : noMatch\.message/);
  const css = strip(read("styles/products.css"));
  assert.match(css, /\.catalog-search-title \{ font-weight: 400; \}/);
  assert.match(css, /\.catalog-search-title strong \{ font-weight: 600; \}/);
});
