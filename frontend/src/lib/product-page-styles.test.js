import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// SCRUM-185: the redesigned product page. These read the sources, like the other *-styles tests.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("only the large picture carries the view-transition name, product-image-<id>", () => {
  const detail = read("components/ProductDetail.jsx");
  assert.equal(detail.match(/viewTransitionName/g).length, 1);
  assert.match(detail, /viewTransitionName: `product-image-\$\{product\.id\}`/);
  // The picture or, when it is missing, its placeholder: one of the two is on the page.
  assert.equal(detail.match(/style=\{transitionName\}/g).length, 2);
  assert.match(detail, /\? \(\s*<img ref=\{picture\} className="product-image"[\s\S]*?\) : <div ref=\{picture\} className="image-placeholder"/);
});

// SCRUM-184 changes the rule of SCRUM-185 deliberately: the card may carry the name too, but never in its markup (Deals
// and Popular can show one product twice, and two elements with one name cancel the transition). It is put on the
// clicked card's picture through a ref at the click, by lib/product-transition.js, and taken off again.
test("the card's picture gets the name only at the click, through a ref", () => {
  const card = read("components/ProductCard.jsx");
  assert.doesNotMatch(card, /viewTransitionName|view-transition-name/, "no name in the card's markup or style");
  assert.match(card, /<img ref=\{picture\} className="product-image"/);
  assert.match(card, /<div ref=\{picture\} className="image-placeholder">/);
  assert.match(card, /startProductTransition\(\{ event, id: product\.id, picture: picture\.current,/);
  assert.match(card, /<Link to=\{href\} state=\{linkState\} onClick=\{openProduct\}>/);
  assert.match(card, /const linkState = \{ product, shownImage \};/);
  assert.match(read("lib/product-transition.js"), /picture\.style\.viewTransitionName = name;/);
});

test("the product page draws the card's product at once and opens at the top", () => {
  const page = read("pages/ProductPage.jsx");
  assert.match(page, /const handoff = cardHandoff\(location\.state, id\);/);
  assert.match(page, /initialImage=\{handoff\?\.shownImage \?\? 0\}/);
  assert.match(page, /useLayoutEffect\(\(\) => \{\s*if \(!fromCard\) return;\s*window\.scrollTo\(0, 0\);\s*productPageReady\(id\);/);
  assert.match(page, /status === "loading" && !product && <LoadingState/);
});

test("the card's heart sits in the picture frame, is named by the product and is a 44px target", () => {
  const card = read("components/ProductCard.jsx");
  assert.match(card, /<div className="product-media">[\s\S]*<ProductCardHeart product=\{product\} \/>\s*<\/div>/);
  const heart = read("components/ProductCardHeart.jsx");
  assert.match(heart, /if \(role === "staff"\) return null;/);
  assert.match(heart, /aria-label=\{heartLabel\(product\.name, saved === true\)\}\s*aria-pressed=\{saved === true\}/);
  assert.match(heart, /className="card-heart-note" role="status"/);
  assert.match(heart, /Log in with a customer account<\/Link> to use a wishlist\./);
  const css = read("styles/products.css");
  assert.match(css, /\.card-heart-button \{[^}]*position: absolute; top: var\(--space-xxs\); right: var\(--space-xxs\);[^}]*width: var\(--touch-target\); height: var\(--touch-target\)/);
  assert.match(css, /\.card-heart-button::before \{[^}]*inset: 2px;[^}]*background: color-mix\(in srgb, var\(--header\) 55%, transparent\)/);
  assert.match(css, /\.card-heart-button\[aria-pressed="true"\] \.wishlist-heart \{ fill: var\(--heart\); \}/);
  // The note is absolute in the picture frame (the card moves on hover, so never fixed) and as wide as the frame at most.
  assert.match(css, /\.card-heart-note \{\s*position: absolute;[^}]*max-width: calc\(100% - 2 \* var\(--space-xxs\)\)/);
  assert.match(css, /\.card-heart-note \{[^}]*animation: product-note-life var\(--product-note-life\) linear forwards;/);
  assert.doesNotMatch(css, /card-heart[^{]*\{[^}]*position: fixed/);
  assert.match(css, /\.product-rating \.review-stars \{[^}]*color: var\(--star\);/);
  assert.match(read("styles/reviews.css"), /\.review-stars \{ color: var\(--accent\);/, "the shared rule stays");
});

test("the product page's heart and the card's heart share one behaviour and one wishlist request", () => {
  for (const file of ["components/WishlistButton.jsx", "components/ProductCardHeart.jsx"]) {
    const source = read(file);
    assert.match(source, /useWishlistHeart\(/, file);
    assert.doesNotMatch(source, /fetchWishlist|addWishlistItem|flyTo/, file);
  }
  const hook = read("hooks/useWishlistHeart.js");
  assert.match(hook, /wishlistStore\(\)/);
  assert.doesNotMatch(hook, /fetchWishlist/);
  assert.match(read("hooks/useWishlistCount.js"), /store\.load\(accountKey, \{ fresh: true \}\)/);
});

test("the card's Add to cart flies the picture to the cart like the product page's", () => {
  const card = read("components/ProductCard.jsx");
  assert.match(card, /const flight = flyPicture\(\{ picture: picture\.current, button: actions\.current \}\);/);
  assert.match(card, /flight\?\.cancel\(\);\s*release\?\.\(false\);/);
  assert.match(read("components/AddToCart.jsx"), /flyPicture\(\{ picture: flightSource\?\.\(\), button: addButton\.current \}\)/);
});

test("the gallery keeps SCRUM-197's thumbnails in a 4-column strip and stays in view on wide screens", () => {
  const detail = read("components/ProductDetail.jsx");
  assert.match(detail, /gallery\.length > 1 && \(\s*<div className="product-thumbs">/);
  assert.match(detail, /aria-pressed=\{index === shownImage\}/);
  assert.match(detail, /useState\(\(\) => initialImageIndex\(initialImage, gallery\.length\)\)/);
  const css = read("styles/product-detail.css");
  assert.match(css, /\.product-thumbs \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.product-image-frame \{[^}]*aspect-ratio: 1;/);
  assert.match(css, /@media \(min-width: 769px\) \{\s*\.product-page \.product-detail \.product-gallery \{ position: sticky;/);
});

test("the action row is [quantity pill] [Add to cart] [heart]", () => {
  const detail = read("components/ProductDetail.jsx");
  assert.match(detail, /<div className="product-actions">\s*<AddToCart product=\{product\} flightSource=\{\(\) => picture\.current\} \/>\s*<WishlistButton productId=\{product\.id\} \/>/);
  const cart = read("components/AddToCart.jsx");
  assert.match(cart, /aria-label="Decrease quantity"/);
  assert.match(cart, /aria-label="Increase quantity"/);
  assert.match(cart, /aria-live="polite"/);
  assert.match(cart, /label="Quantity" hideLabel/);
  const heart = read("components/WishlistButton.jsx");
  assert.match(heart, /className="wishlist-toggle" aria-label="Save to wishlist"\s*aria-pressed=\{saved === true\}/);
  assert.match(heart, /className="wishlist-login" role="status"/);
  assert.match(heart, /Log in with a customer account<\/Link> to use a wishlist\./);
});

test("the touch targets of the new controls are 44px", () => {
  const detail = read("styles/product-detail.css");
  assert.match(detail, /\.wishlist-toggle \{[^}]*width: var\(--touch-target\); height: var\(--touch-target\)/);
  assert.match(detail, /\.product-thumb \{[^}]*min-height: var\(--touch-target\)/);
  assert.match(read("styles/add-to-cart.css"), /\.quantity-step \{[^}]*width: var\(--touch-target\)/);
  assert.match(read("styles/reviews.css"), /\.star-input-star \{[^}]*width: var\(--touch-target\); height: var\(--touch-target\)/);
});

test("reduced motion turns the page's animations and transitions off", () => {
  const blocks = name => (read(`styles/${name}.css`).match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\}\s*$/) ?? [""])[0];
  assert.match(blocks("product-detail"), /transition: none/);
  assert.match(blocks("product-detail"), /\.wishlist-login \{ animation-name: product-note-hold; \}/);
  assert.match(blocks("reviews"), /\.rating-bar-fill, \.review-comment, \.star-input-glyph\.is-popping \{ animation: none; \}/);
  assert.match(blocks("add-to-cart"), /transition: none/);
  assert.match(read("components/AddToCart.jsx"), /!reducedMotion\(\)/);
  assert.match(read("lib/fly.js"), /reducedMotion\(doc\.defaultView\)/);
});

test("stars and the saved heart use their tokens; no fixed colors", () => {
  for (const name of ["product-detail", "reviews", "add-to-cart"]) {
    const css = read(`styles/${name}.css`);
    assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:white|black)\b(?!-)|rgba?\(|var\(--[\w-]+, /g) ?? [], [], name);
  }
  assert.match(read("styles/reviews.css"), /\.star-meter-fill \{[^}]*color: var\(--star\)/);
  assert.match(read("styles/product-detail.css"), /\.wishlist-toggle\[aria-pressed="true"\] \{[^}]*color: var\(--heart\)/);
  const tokens = read("styles/design-system.css");
  for (const token of ["--star", "--heart", "--warn"]) assert.equal(tokens.match(new RegExp(`${token}:`, "g")).length, 2, token);  // light and [data-theme="dark"] (SCRUM-255)
});

test("both header bubbles bump when a flight lands; only the wishlist one also on a count change", () => {
  const header = read("components/Header.jsx");
  assert.match(header, /useBadgeBump\(wishlistCount, "wishlist"\)/);
  assert.match(header, /useBadgeBump\(cartCount, "cart", \{ bumpOnChange: false \}\)/);
  assert.match(header, /className=\{cartBump > 0 \? "site-cart-count is-bumping" : "site-cart-count"\}/);
  assert.match(read("styles/site-header.css"), /:is\(\.site-wishlist-count, \.site-cart-count\)\.is-bumping \{ animation: site-header-badge-bump/);
});
