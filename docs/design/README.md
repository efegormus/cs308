# Storefront implementation

The [design system](../../DESIGN.md) defines the visual rules. This guide maps them to the React implementation. The [styles](../../frontend/src/styles/) are the authoritative source of rendered values.

## Building a page

1. Add the route in [App.jsx](../../frontend/src/App.jsx) under the shared layout. Check both direct links and navigation after signing in.
2. Use the [shared UI components](../../frontend/src/components/ui/) for controls, forms, tables and dialogs. Import the component stylesheet where required. Use the tokens in [design-system.css](../../frontend/src/styles/design-system.css).
3. Handle loading, empty and failure states with the [shared request components](../../frontend/request-states.md). Keep errors next to the affected controls and give a failed read a retry action.
4. Check keyboard focus, reduced motion, narrow screens, empty data and role restrictions. See [browser checks](../testing/ci.md#browser-checks).

## Storefront

| View | Source | Behavior |
| --- | --- | --- |
| Home | [HomePage](../../frontend/src/pages/HomePage.jsx) | The hero, categories, deals and popular items share one product list sorted by popularity. |
| Catalog | [ProductsPage](../../frontend/src/pages/ProductsPage.jsx) | The URL carries category, search and filter state. Check direct and bookmarked links. |
| Product | [ProductDetail](../../frontend/src/components/ProductDetail.jsx) | The gallery badge and the quantity line use the same stock rules. |
| Account | [Authentication](../api/authentication.md) | Role checks and safe return URLs apply after login. |
| Staff | [AdminPanelPage](../../frontend/src/pages/AdminPanelPage.jsx) | Product and sales managers share the panel shell. Support agents have a separate [workspace](../api/support-chat.md). |

## Design references

The [coverflow prototype](home-coverflow-prototype.html) documents an earlier interaction study. It is separate from the current home page.
The [HP design analysis](reference-hp-DESIGN.md) records the original reference.
