import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// SCRUM-243: a wrong role gets the "No access" block, never a bare line, and the block uses tokens only.
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

test("PurchaseAccess shows NoAccess to a wrong role", () => {
  const access = read("components/PurchaseAccess.jsx");
  assert.match(access, /if \(!roles\.includes\(account\.role\)\) return <NoAccess roles=\{roles\} role=\{account\.role\} as=\{heading\} \/>;/);
  assert.doesNotMatch(access, /<p role="alert">/);
});

test("NoAccess has a heading, the required role, the visitor's role and a way back to the role's page", () => {
  const view = read("components/NoAccess.jsx");
  assert.match(view, /role="alert" aria-labelledby="no-access-title"/);
  assert.match(view, /<Heading id="no-access-title"[^>]*>No access<\/Heading>/);
  assert.match(view, /account is required for this page\./);
  assert.match(view, /You are signed in as a \{roleName\(role\)\}/);
  assert.match(view, /to=\{accountPath\(role\)\}/);
});

test("pages with their own title put the No access heading under it", () => {
  for (const page of ["OrdersPage", "CheckoutPage", "OrderConfirmationPage", "WishlistPage", "SupportPage"]) {
    assert.match(read(`pages/${page}.jsx`), /<h1[^>]*>[\s\S]*<PurchaseAccess role="\w+" heading="h2">/, page);
  }
  for (const page of ["DashboardPage", "ProfilePage", "AdminPanelPage"]) assert.doesNotMatch(read(`pages/${page}.jsx`), /heading="h2"/, page);
});

test("the admin panel says No access for the other manager's section", () => {
  assert.match(read("pages/AdminPanelPage.jsx"), /if \(owner\) return <NoAccess roles=\{\[owner\]\} role=\{account\.role\} \/>;/);
});

test("the No access styles use design tokens only", () => {
  const css = read("styles/no-access.css");
  assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|\b(?:white|black)\b/g) ?? [], []);
});

test("every page that checks a role goes through PurchaseAccess", () => {
  const pages = readdirSync(new URL("../pages/", import.meta.url)).filter(name => name.endsWith(".jsx"));
  for (const name of pages) assert.doesNotMatch(read(`pages/${name}`), /account is required for this page/, name);
});
