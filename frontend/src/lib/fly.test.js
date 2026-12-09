import test from "node:test";
import assert from "node:assert/strict";
import {
  BADGE_BUMP_EVENT, BADGE_HOLD_GRACE, badgeHeld, bumpBadge, documentZoom, FLIGHT_TARGETS, flightPath, flightScale, flightStart,
  flyPicture, flyTo,
  holdBadge, isVisibleRect
} from "./fly.js";

// SCRUM-185: flights from the product page to the header icons.
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

test("flightPath goes from the center of one rectangle to the center of the other", () => {
  const path = flightPath(rect(100, 500, 40, 40), rect(900, 10, 44, 44));
  assert.deepEqual({ left: path.left, top: path.top, width: path.width, height: path.height }, { left: 100, top: 500, width: 40, height: 40 });
  assert.equal(path.dx, 922 - 120);
  assert.equal(path.dy, 32 - 520);
});

test("flightPath centers a fixed-size copy on the source", () => {
  const path = flightPath(rect(0, 0, 400, 400), rect(1000, 0, 44, 44), { size: 48 });
  assert.equal(path.width, 48);
  assert.equal(path.left, 200 - 24);
  assert.equal(path.top, 200 - 24);
  assert.equal(path.dx, 1022 - 200);
});

test("flightPath divides by the page zoom, because rectangles are measured zoomed", () => {
  const path = flightPath(rect(200, 400, 80, 80), rect(1000, 0, 88, 88), { zoom: 2 });
  assert.equal(path.left, 100);
  assert.equal(path.top, 200);
  assert.equal(path.width, 40);
  assert.equal(path.dx, (1044 - 240) / 2);
  assert.equal(path.dy, (44 - 440) / 2);
  const sized = flightPath(rect(0, 0, 200, 200), rect(0, 0, 10, 10), { size: 48, zoom: 2 });
  assert.equal(sized.width, 48, "a CSS size stays the same inside the zoomed page");
  assert.equal(sized.left, (100 - 48) / 2);
  assert.deepEqual(flightPath(rect(0, 0, 10, 10), rect(0, 0, 10, 10), { zoom: 0 }).width, 10, "a bad zoom counts as 1");
});

test("flightScale shrinks to about the target icon and never grows", () => {
  assert.equal(flightScale(48, 44), Math.min(1, (44 * 0.6) / 48));
  assert.equal(flightScale(20, 44), 1);
  assert.equal(flightScale(1000, 10), 0.15);
  assert.equal(flightScale(0, 44), 0.4);
});

test("isVisibleRect needs a size", () => {
  assert.equal(isVisibleRect(rect(0, 0, 10, 10)), true);
  assert.equal(isVisibleRect(rect(0, 0, 0, 0)), false);
  assert.equal(isVisibleRect(null), false);
});

test("flightStart uses the picture while it is on screen, else the button", () => {
  const viewport = { width: 400, height: 800 };
  const picture = rect(0, 100, 300, 300);
  const button = rect(0, 600, 200, 44);
  assert.equal(flightStart(picture, button, viewport), picture);
  assert.equal(flightStart(rect(0, -400, 300, 300), button, viewport), button, "scrolled away above");
  assert.equal(flightStart(rect(0, 900, 300, 300), button, viewport), button, "below the fold");
  assert.equal(flightStart(rect(0, -400, 300, 300), null, viewport), null);
});

test("a held badge ignores count changes until the grace after its release", () => {
  const waits = [];
  const target = new EventTarget();
  const bumps = [];
  target.addEventListener(BADGE_BUMP_EVENT, event => bumps.push(event.detail.badge));
  assert.equal(badgeHeld("cart"), false);
  const release = holdBadge("cart", { target, wait: (fn, ms) => waits.push([fn, ms]) });
  assert.equal(badgeHeld("cart"), true);
  assert.equal(badgeHeld("wishlist"), false);
  release(true);
  assert.deepEqual(bumps, ["cart"], "the landing bumps it");
  assert.equal(badgeHeld("cart"), true, "still held during the grace");
  assert.equal(waits[0][1], BADGE_HOLD_GRACE);
  waits[0][0]();
  assert.equal(badgeHeld("cart"), false);
  release(true);
  assert.deepEqual(bumps, ["cart"], "a second release does nothing");
});

test("a cancelled flight releases without a bump", () => {
  const target = new EventTarget();
  let bumped = 0;
  target.addEventListener(BADGE_BUMP_EVENT, () => { bumped += 1; });
  const release = holdBadge("wishlist", { target, wait: null });
  release(false);
  assert.equal(bumped, 0);
  assert.equal(badgeHeld("wishlist"), false);
});

test("bumpBadge names the badge", () => {
  const target = new EventTarget();
  let detail = null;
  target.addEventListener(BADGE_BUMP_EVENT, event => { detail = event.detail; });
  bumpBadge("wishlist", target);
  assert.deepEqual(detail, { badge: "wishlist" });
});

test("documentZoom reads the body's CSS zoom and falls back to 1", () => {
  assert.equal(documentZoom({ body: { currentCSSZoom: 1.25 } }), 1.25);
  assert.equal(documentZoom({ body: {} }), 1);
  assert.equal(documentZoom(undefined), 1);
});

test("flyTo does nothing with reduced motion, without a target icon or without the Web Animations API", () => {
  const copy = { style: {}, animate() { throw new Error("must not animate"); } };
  const view = reduced => ({ matchMedia: () => ({ matches: reduced }) });
  const doc = (reduced, target) => ({ defaultView: view(reduced), querySelector: () => target, body: {} });
  const icon = { getBoundingClientRect: () => rect(900, 10, 44, 44) };
  const from = rect(0, 0, 40, 40);
  assert.equal(flyTo({ badge: "cart", fromRect: from, copy, duration: 800, doc: doc(true, icon) }), null);
  assert.equal(flyTo({ badge: "cart", fromRect: from, copy, duration: 800, doc: doc(false, null) }), null);
  const hidden = { getBoundingClientRect: () => rect(0, 0, 0, 0) };
  assert.equal(flyTo({ badge: "cart", fromRect: from, copy, duration: 800, doc: doc(false, hidden) }), null);
  assert.equal(flyTo({ badge: "cart", fromRect: from, copy: { style: {} }, duration: 800, doc: doc(false, icon) }), null);
  assert.equal(flyTo({ badge: "cart", fromRect: null, copy, duration: 800, doc: doc(false, icon) }), null);
});

// A small page for flyPicture: elements record their style and animations; the header icon is at the top right.
function fakePage({ width = 1280, height = 800 } = {}) {
  const made = [];
  const element = tag => {
    const node = {
      tagName: tag.toUpperCase(), style: {}, attributes: {}, children: [], className: "",
      setAttribute(name, value) { this.attributes[name] = value; },
      append(child) { this.children.push(child); },
      remove() { this.removed = true; },
      animate(frames, options) {
        (this.animations ??= []).push({ frames, options });
        return { finished: Promise.resolve(), cancel() {} };
      }
    };
    made.push(node);
    return node;
  };
  const icon = { getBoundingClientRect: () => rect(1200, 14, 44, 44) };
  const doc = {
    made, createElement: element, body: element("body"),
    defaultView: { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: false }) },
    querySelector: selector => (selector === FLIGHT_TARGETS.cart ? icon : null)
  };
  return doc;
}

test("flyPicture flies a 48px copy of the card's or the page's picture to the cart (SCRUM-184)", async () => {
  const doc = fakePage();
  const picture = { tagName: "IMG", currentSrc: "/images/a.jpg", src: "/images/a.jpg?x",
    getBoundingClientRect: () => rect(100, 200, 300, 300) };
  const flight = flyPicture({ picture, button: null, doc });
  assert.ok(flight);
  const copy = doc.made.find(node => node.tagName === "IMG");
  assert.equal(copy.src, "/images/a.jpg");
  assert.equal(copy.alt, "");
  assert.equal(copy.className, "fly-picture");
  const carrier = doc.made.find(node => node.className === "fly-copy");
  assert.equal(carrier.style.width, "48px");
  assert.equal(carrier.style.left, `${100 + 150 - 24}px`);
  assert.equal(await flight.landed, true);
  assert.equal(carrier.removed, true);
});

test("flyPicture starts from the button when the picture is off screen, and clones a placeholder", () => {
  const doc = fakePage({ height: 600 });
  const placeholder = {
    tagName: "DIV", getBoundingClientRect: () => rect(20, -500, 300, 300),
    cloneNode() { return { style: {}, removeAttribute(name) { this.removedAttribute = name; }, animate: () => ({ finished: Promise.resolve(), cancel() {} }) }; }
  };
  const button = { getBoundingClientRect: () => rect(20, 500, 300, 44) };
  assert.ok(flyPicture({ picture: placeholder, button, doc }));
  const carrier = doc.made.find(node => node.className === "fly-copy");
  assert.equal(carrier.style.top, `${500 + 22 - 24}px`);
  assert.equal(carrier.children[0].removedAttribute, "style");
  assert.equal(carrier.children[0].className, "fly-picture");
  assert.equal(flyPicture({ picture: null, doc }), null);
});
