// The admin panel's sections per role (SCRUM-124). Pure, so Node can test it. The server still checks every role;
// this only decides what the menu offers. Every path is under /manage, which role-routes.js already protects.

const OVERVIEW = { id: "overview", path: "/manage", label: "Overview" };
const LOW_STOCK = { id: "low-stock", path: "/manage/low-stock", label: "Low stock" };

const SECTIONS = {
  ProductManager: [
    OVERVIEW,
    { id: "deliveries", path: "/manage/deliveries", label: "Deliveries" },
    { id: "reviews", path: "/manage/reviews", label: "Reviews" },
    { id: "stock", path: "/manage/stock", label: "Stock" },
    { id: "catalog", path: "/manage/catalog", label: "Catalog" }
  ],
  SalesManager: [
    OVERVIEW,
    { id: "invoices", path: "/manage/invoices", label: "Invoices" },
    { id: "pricing", path: "/manage/pricing", label: "Pricing" },
    { id: "discounts", path: "/manage/discounts", label: "Discounts" },
    { id: "returns", path: "/manage/returns", label: "Returns" }
  ]
};

/** The menu items of a role, in menu order. Any other role gets none. */
export function adminSections(role) {
  return SECTIONS[role] ?? [];
}

/**
 * The section for the route's :section segment (undefined for /manage itself), or null when the role has no such
 * section, so the page can send the visitor back to the overview.
 */
export function resolveSection(role, segment) {
  const sections = adminSections(role);
  if (sections.length === 0) return null;
  if (segment === undefined || segment === null || segment === "") return sections[0];
  const id = String(segment).toLowerCase();
  // Keep existing overview/bookmark links working without a duplicate menu entry.
  if (role === "ProductManager" && id === LOW_STOCK.id) return LOW_STOCK;
  return sections.find(section => section.id === id && section.id !== OVERVIEW.id) ?? null;
}

/**
 * SCRUM-243: the manager role whose menu has this section (null for the overview, low stock or an unknown segment).
 * The panel shows "No access" for the other manager's section instead of silently sending the visitor to the overview.
 */
export function sectionOwner(segment) {
  const id = String(segment ?? "").toLowerCase();
  if (!id || id === OVERVIEW.id) return null;
  if (id === LOW_STOCK.id) return "ProductManager";
  return Object.keys(SECTIONS).find(role => SECTIONS[role].some(section => section.id === id)) ?? null;
}
