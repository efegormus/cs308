# Catalog counts and empty categories (SCRUM-190)

The sidebar omits categories with zero matching products under normal browsing,
search and filters. A category with products only in descendants remains visible
and includes those descendants in its count. Out-of-stock products are products,
not empty categories: they remain counted unless the customer selects In stock
only. A directly selected empty category and its ancestors remain available as
navigation context, so a saved category link never silently changes selection.

Section headings distinguish the preview from the matching total. A collapsed
12-product section says `Showing 3 of 12 products`; expanding changes the label
to `12 products`, and collapsing restores the preview label. Smaller sections use
`1 product` or `3 products` without a misleading preview. The page summary still
counts all matching products across sections, rather than only rendered cards.
Sorting, category grouping, API contracts and purchase actions are unchanged.

Verification:

- 731 frontend tests pass, including filtered/expanded counts, selected empty
  categories, descendant totals and out-of-stock behavior.
- Production frontend build passes.
- Six Python browser-verifier helper tests pass; the verifier expects the new
  preview labels and skips empty sidebar roots.
- Real browser against the local API: inject an empty category response without
  mutating data; verify default omission, direct empty-category selection,
  expand/collapse card counts and matching labels.
- 1280/480/375px in light and dark themes: no page overflow or browser exceptions.

This check uses only reads and response mocks. It does not reset or edit the
shared/local demonstration database.
