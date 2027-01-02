# Siesta frontend

The storefront, sign-in pages and staff workspaces use React, React Router and Vite. Run commands in this guide from `frontend/` with Node.js 22.22+ and npm.

## Run it

```sh
npm ci
npm run dev
```

The dev server is at http://localhost:5173. It forwards `/api` requests and `/hubs` WebSockets to ASP.NET on
http://localhost:5200, so start the backend first. See
[local development](../docs/development/local-development.md).

## Build and test

```sh
npm run build
npm test
```

`npm run build` writes to `dist/`. `npm test` runs the unit tests with Node's built-in
test runner.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/App.jsx` | The routes |
| `src/components/` | `Layout`, `Header` and `Footer`, and the product list parts `ProductCard`, `CategorySection` and `CategoryMenu` |
| `src/auth/AuthProvider.jsx` | `AuthProvider` and the `useAuth()` hook |
| `src/hooks/useCatalog.js` | `useCatalog()`, which loads categories, brands and the filtered product page |
| `src/lib/auth-utils.js` | Pure helpers such as `safeReturnUrl` and `loginHref` |
| `src/lib/catalog-api.js` | The catalog API client: category, brand, product-list, paged-list and detail requests |
| `src/lib/wishlist-api.js` | Authenticated wishlist reads and CSRF-protected updates |
| `src/lib/product-display.js`, `src/lib/category-display.js` | Pure helpers for prices, image URLs, stock text, category ids and count labels |
| `src/pages/` | One component per route |
| `src/styles/` | The CSS |

## The product list

`/products` shows a filter sidebar beside one section per category. A link such as
`/products?categoryId=3` shows that category and its subcategories; an older `/products#category-3` link becomes the
same filter. The category, brand, inclusive price range, "In stock only" (`inStock=1`) and the search are in the URL.
The page calls `useCatalog()`, which loads every product matching the search, brand and price again whenever those
change:

```js
useCatalog({ search: "pixel", brandId: 4, minPrice: 100, maxPrice: 500 });
```

The category, "In stock only", each section's sort (name, price both ways, popularity) and "View all" are applied in
the browser (`lib/catalog-sections.js`); a section's Popularity sort asks `GET /api/products?sort=popularity` once.
The client asks for pages of 100 (`fetchMatchingProducts`); callers that omit `page` and `pageSize` still receive the
legacy product array. The API client throws a `CatalogError` with the HTTP status when a request fails.
Out-of-stock products stay in the list with an Out of stock label.

Product detail pages use the public detail response, including active brand names and ordered product images.
Customers can add products to `/wishlist`; the wishlist page uses owner-scoped customer APIs and requires login.
Order history is also backed by the customer API and is paged with its existing `beforeId` cursor.

For reusable loading, retry and error handling, see [shared request states](request-states.md).

## Styles

Global styles are imported in [main.jsx](src/main.jsx). Extend the shared tokens in
[design-system.css](src/styles/design-system.css) and scope new selectors to the relevant page.
[Header styles](src/styles/site-header.css), [account forms](src/styles/auth.css) and
[layout](src/styles/layout.css) live separately. See the [UI guide](../docs/design/README.md).

## Sessions and purchasing

[App.jsx](src/App.jsx) registers all routes, including `/login` and `/register`.
The [authentication provider](src/auth/AuthProvider.jsx) restores the session and merges
guest selections with a fresh CSRF token. Unresolved conflicts block checkout.

The customer flow goes from `/cart` to `/checkout`, `/order-confirmation?orderId=…` and `/orders`.
Retry metadata is scoped to the signed-in customer and excludes card input.
Product managers handle delivery changes in `/manage/deliveries`. Older `/deliveries` bookmarks redirect there.

See [React hosting](../docs/development/react-hosting.md) for production builds, deep links and publishing.
