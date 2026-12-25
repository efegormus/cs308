import test from "node:test";
import assert from "node:assert/strict";
import { adminSections, resolveSection, sectionOwner } from "./admin-menu.js";
import { canAccess } from "./role-routes.js";

test("the product manager's menu is Overview, Deliveries, Reviews, Stock and Catalog, in that order", () => {
  assert.deepEqual(adminSections("ProductManager").map(item => [item.label, item.path]), [
    ["Overview", "/manage"], ["Deliveries", "/manage/deliveries"], ["Reviews", "/manage/reviews"],
    ["Stock", "/manage/stock"], ["Catalog", "/manage/catalog"]
  ]);
});

test("the sales manager's menu is Overview, Invoices, Pricing, Discounts and Returns, in that order", () => {
  assert.deepEqual(adminSections("SalesManager").map(item => [item.label, item.path]), [
    ["Overview", "/manage"], ["Invoices", "/manage/invoices"], ["Pricing", "/manage/pricing"], ["Discounts", "/manage/discounts"],
    ["Returns", "/manage/returns"]
  ]);
});

test("customers, support agents, guests and unknown roles get no admin menu", () => {
  for (const role of ["Customer", "SupportAgent", null, undefined, "", "productmanager", "Admin"]) {
    assert.deepEqual(adminSections(role), [], String(role));
    assert.equal(resolveSection(role, undefined), null, String(role));
  }
});

test("every menu path is a protected page that only its role (of the two managers) may open", () => {
  for (const role of ["ProductManager", "SalesManager"]) {
    for (const item of adminSections(role)) {
      assert.equal(canAccess(role, item.path), true, `${role} ${item.path}`);
      assert.equal(canAccess("Customer", item.path), false, `Customer ${item.path}`);
      assert.equal(canAccess(null, item.path), false, `guest ${item.path}`);
    }
  }
});

test("a section segment resolves only to the role's own sections", () => {
  assert.equal(resolveSection("ProductManager", undefined).id, "overview");
  assert.equal(resolveSection("SalesManager", "").id, "overview");
  assert.equal(resolveSection("ProductManager", "reviews").id, "reviews");
  assert.equal(resolveSection("ProductManager", "Low-Stock").id, "low-stock");
  assert.equal(resolveSection("SalesManager", "invoices").id, "invoices");
  // Another role's section, an unknown one and the overview's own id under /manage/ are not sections.
  assert.equal(resolveSection("ProductManager", "invoices"), null);
  assert.equal(resolveSection("SalesManager", "reviews"), null);
  assert.equal(resolveSection("SalesManager", "nope"), null);
  assert.equal(resolveSection("ProductManager", "overview"), null);
});

test("only the sales manager has the Pricing section", () => {
  assert.equal(resolveSection("SalesManager", "pricing").id, "pricing");
  assert.equal(resolveSection("ProductManager", "pricing"), null);
});

test("only the sales manager has the Returns section", () => {
  assert.equal(resolveSection("SalesManager", "returns").id, "returns");
  assert.equal(resolveSection("ProductManager", "returns"), null);
});

// SCRUM-243: the other manager's section shows "No access" instead of the overview.
test("sectionOwner names the manager whose menu has the section", () => {
  for (const id of ["deliveries", "reviews", "stock", "catalog", "low-stock", "Catalog"]) assert.equal(sectionOwner(id), "ProductManager", id);
  for (const id of ["invoices", "pricing", "discounts", "returns"]) assert.equal(sectionOwner(id), "SalesManager", id);
  for (const id of [undefined, null, "", "overview", "nope"]) assert.equal(sectionOwner(id), null, String(id));
  for (const role of ["ProductManager", "SalesManager"]) {
    for (const item of adminSections(role)) if (item.id !== "overview") assert.equal(sectionOwner(item.id), role, item.id);
  }
});
