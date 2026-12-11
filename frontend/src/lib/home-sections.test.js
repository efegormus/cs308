import test from "node:test";
import assert from "node:assert/strict";
import { categoryCards, categoryPicture, dealProducts, heroProducts, popularProducts } from "./home-sections.js";

const categories = [
  { id: 1, name: "Phones", parentId: null },
  { id: 2, name: "TV & Video", parentId: null },
  { id: 3, name: "Smartphones", parentId: 1 },
  { id: 4, name: "Drones", parentId: null },
  { id: 5, name: "Empty", parentId: null }
];

function product(id, fields = {}) {
  return { id, name: `Product ${id}`, price: 100, listPrice: 100, stockQuantity: 5, categoryId: 1, imageUrl: `/p${id}.jpg`, ...fields };
}

test("categoryPicture finds the picture by name and gives null for an unknown category", () => {
  assert.equal(categoryPicture("Phones"), "/assets/catalog/phones.svg");
  assert.equal(categoryPicture("TV & Video"), "/assets/catalog/tv-video.svg");
  assert.equal(categoryPicture(" Audio "), "/assets/catalog/audio.svg");
  assert.equal(categoryPicture("Drones"), null);
  assert.equal(categoryPicture(undefined), null);
});

test("categoryCards counts subcategory products under the top-level category and leaves out empty ones", () => {
  const products = [product(1), product(2, { categoryId: 3 }), product(3, { categoryId: 2 }), product(4, { categoryId: 4 })];
  const cards = categoryCards(categories, products);
  assert.deepEqual(cards.map(card => [card.name, card.count]), [["Phones", 2], ["Drones", 1], ["TV & Video", 1]]);
  assert.equal(cards[0].href, "/products?categoryId=1");
  assert.equal(cards[1].picture, null);
});

test("categoryCards survives a looping category tree", () => {
  const loop = [{ id: 1, name: "A", parentId: 2 }, { id: 2, name: "B", parentId: 1 }];
  assert.deepEqual(categoryCards(loop, [product(1)]), []);
});

test("dealProducts keeps in-stock discounted products, biggest discount first", () => {
  const products = [
    product(1, { price: 90 }),
    product(2, { price: 70 }),
    product(3, { price: 50, stockQuantity: 0 }),
    product(4),
    product(5, { price: 70, name: "A product" })
  ];
  assert.deepEqual(dealProducts(products).map(p => p.id), [5, 2, 1]);
  assert.deepEqual(dealProducts(products, 1).map(p => p.id), [5]);
});

test("popularProducts keeps the order, skips the deals and sold-out products", () => {
  const products = [product(1), product(2, { stockQuantity: 0 }), product(3), product(4), product(5), product(6)];
  assert.deepEqual(popularProducts(products, [product(3)]).map(p => p.id), [1, 4, 5, 6]);
  assert.deepEqual(popularProducts(products, [], 2).map(p => p.id), [1, 3]);
});

test("heroProducts takes the first products that have a picture", () => {
  const products = [product(1, { imageUrl: null }), product(2), product(3, { imageUrl: "" }), product(4), product(5), product(6)];
  assert.deepEqual(heroProducts(products).map(p => p.id), [2, 4, 5]);
});


test("category photos stay inside the category tree and prefer distinct brands/models with safe images", () => {
  const products = [
    product(1, { brandName: "Apple", model: "Phone 16" }),
    product(2, { categoryId: 3, brandName: "Apple", model: "Phone 16" }),
    product(3, { categoryId: 3, brandName: "Samsung", model: "S25" }),
    product(4, { brandName: "Google", model: "Pixel" }),
    product(5, { brandName: "Other", model: "Unsafe", imageUrl: "javascript:alert(1)" }),
    product(6, { categoryId: 2, brandName: "Sony", model: "TV" })
  ];
  const cards = categoryCards(categories, products);
  assert.deepEqual(cards.find(card => card.id === 1).pictures, ["/p1.jpg", "/p3.jpg", "/p4.jpg"]);
  assert.deepEqual(cards.find(card => card.id === 2).pictures, ["/p6.jpg"]);
  assert.equal(cards.find(card => card.id === 1).count, 5);
});


test("hero photography prioritizes devices across categories instead of a popular accessory", () => {
  const families = [{ id: 1, name: "Phones", parentId: null }, { id: 2, name: "Laptops", parentId: null },
    { id: 3, name: "Audio", parentId: null }, { id: 4, name: "Accessories", parentId: null }];
  const products = [product(1, { categoryId: 4 }), product(2, { categoryId: 1 }), product(3, { categoryId: 2 }), product(4, { categoryId: 3 })];
  assert.deepEqual(heroProducts(products, 3, families).map(item => item.id), [2, 3, 4]);
  assert.deepEqual(heroProducts(products, 2).map(item => item.id), [1, 2]);
});
