import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// SCRUM-205: an address that no route matches shows a page, not an empty white screen. Node cannot load .jsx, so
// like the other page tests these read the source.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the not-found page has a title, a main landmark, one h1 and links to the home page and all products", () => {
  const page = read("pages/NotFoundPage.jsx");
  assert.match(page, /<title>Page not found \| Siesta<\/title>/);
  assert.match(page, /<main id="main-content"/);
  assert.equal(page.match(/<h1[ >]/g).length, 1);
  assert.match(page, /<h1[^>]*>Page not found<\/h1>/);
  assert.match(page, /<Link [^>]*to="\/">Go to the home page<\/Link>/);
  assert.match(page, /<Link [^>]*to="\/products">Browse all products<\/Link>/);
});

test("the catch-all route is the last route inside the site layout, so the header and footer stay", () => {
  const app = read("App.jsx");
  assert.match(app, /import NotFoundPage from "\.\/pages\/NotFoundPage\.jsx";/);
  assert.match(app, /<Route path="\/support" element=\{<SupportPage \/>\} \/>\s*<Route path="\*" element=\{<NotFoundPage \/>\} \/>\s*<\/Route>/);
});
