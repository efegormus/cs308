import { reducedMotion } from "./motion.js";
import { CART_FLIGHT_SIZE, FLIGHT_EASE_X, FLIGHT_EASE_Y, PRODUCT_MOTION } from "./product-motion.js";

// Flights to the header (SCRUM-185, shared with the product card in SCRUM-184): a copy of an element flies on a bent
// path to a header icon, and the icon's count bubble bumps when it lands. The path comes from the two elements'
// getBoundingClientRect, never from fixed pixels. The math is pure, so Node can test it; flyTo touches the page.

/** The header icons a flight can land on. */
export const FLIGHT_TARGETS = Object.freeze({
  cart: ".site-header .site-cart",
  wishlist: ".site-header .site-wishlist"
});

/** Sent on window with detail { badge: "cart" | "wishlist" } when the header should bump that count bubble. */
export const BADGE_BUMP_EVENT = "site-badge-bump";

/** How long after a flight the bubble ignores count changes, so a slow count reload does not bump it twice. */
export const BADGE_HOLD_GRACE = 1500;

const usableZoom = zoom => (Number.isFinite(zoom) && zoom > 0 ? zoom : 1);

/**
 * Where the flying copy starts and how far it goes. `from` and `to` are DOMRect-like ({ left, top, width, height },
 * viewport pixels). `size` (CSS pixels) gives the copy a fixed square size, centered on `from`; without it the copy
 * has the size of `from`. `zoom` is the CSS zoom of the page: rectangles are measured zoomed, while the copy's
 * position and transform are set inside the zoomed page, so every length is divided by it.
 * Returns { left, top, width, height } for the copy (CSS pixels, position: fixed), the travel dx/dy and the end scale.
 */
export function flightPath(from, to, { size = null, zoom = 1 } = {}) {
  const z = usableZoom(zoom);
  const width = size === null ? from.width : size * z;
  const height = size === null ? from.height : size * z;
  const fromX = from.left + from.width / 2;
  const fromY = from.top + from.height / 2;
  const toX = to.left + to.width / 2;
  const toY = to.top + to.height / 2;
  return {
    left: (fromX - width / 2) / z,
    top: (fromY - height / 2) / z,
    width: width / z,
    height: height / z,
    dx: (toX - fromX) / z,
    dy: (toY - fromY) / z,
    scale: flightScale(Math.max(width, height), Math.min(to.width, to.height))
  };
}

/** The copy shrinks to a bit over half the target icon, never grows, and never vanishes completely. */
export function flightScale(copySize, targetSize) {
  if (!(copySize > 0) || !(targetSize > 0)) return 0.4;
  return Math.min(1, Math.max(0.15, (targetSize * 0.6) / copySize));
}

/** True when the rectangle has a size, so the element is laid out (a display: none icon gives 0 × 0). */
export function isVisibleRect(rect) {
  return Boolean(rect) && rect.width > 0 && rect.height > 0;
}

/**
 * The rectangle a flight starts from: the picture when part of it is on screen, otherwise the button that was pressed
 * (on a phone the picture may have scrolled away).
 */
export function flightStart(pictureRect, buttonRect, viewport) {
  const onScreen = rect => isVisibleRect(rect) && rect.bottom > 0 && rect.top < viewport.height
    && rect.right > 0 && rect.left < viewport.width;
  if (onScreen(pictureRect)) return pictureRect;
  return isVisibleRect(buttonRect) ? buttonRect : null;
}

// Count changes of a bubble are ignored while a flight to it is on its way (and BADGE_HOLD_GRACE after): the landing
// bumps the bubble instead, so it bumps once, when the copy arrives.
const holds = new Map();

/** True while a flight to `badge` is on its way. */
export function badgeHeld(badge) {
  return (holds.get(badge) ?? 0) > 0;
}

/**
 * Holds `badge` until the returned release(bump) is called; release(true) bumps it at once. The hold ends
 * BADGE_HOLD_GRACE later (`wait` is setTimeout, replaceable in tests). A second call to release does nothing.
 */
export function holdBadge(badge, { target = globalThis.window, wait = globalThis.setTimeout } = {}) {
  holds.set(badge, (holds.get(badge) ?? 0) + 1);
  let released = false;
  return function release(bump = false) {
    if (released) return;
    released = true;
    if (bump) bumpBadge(badge, target);
    const end = () => holds.set(badge, Math.max(0, (holds.get(badge) ?? 1) - 1));
    if (typeof wait === "function") wait(end, BADGE_HOLD_GRACE); else end();
  };
}

/** Asks the header to bump the `badge` bubble now. */
export function bumpBadge(badge, target = globalThis.window) {
  target?.dispatchEvent(new CustomEvent(BADGE_BUMP_EVENT, { detail: { badge } }));
}

/** The CSS zoom of the page (1 where the browser does not report it). */
export function documentZoom(doc = globalThis.document) {
  return usableZoom(doc?.body?.currentCSSZoom);
}

/**
 * Flies `copy` (a fresh element, not in the page) from `fromRect` to the header icon of `badge` in `duration` ms.
 * Returns null and does nothing with reduced motion, without the Web Animations API, or when the icon is missing or
 * not shown. Otherwise returns { landed, cancel }: `landed` resolves to true on arrival and false when cancelled;
 * either way the copy is removed. The caller decides when the bubble bumps (after the request succeeded too).
 */
export function flyTo({ badge, fromRect, copy, duration, size = null, doc = globalThis.document }) {
  if (!doc || reducedMotion(doc.defaultView) || !fromRect || typeof copy?.animate !== "function") return null;
  const target = doc.querySelector(FLIGHT_TARGETS[badge]);
  const toRect = target?.getBoundingClientRect();
  if (!isVisibleRect(toRect) || !isVisibleRect(fromRect)) return null;

  const path = flightPath(fromRect, toRect, { size, zoom: documentZoom(doc) });
  const carrier = doc.createElement("div");
  carrier.className = "fly-copy";
  carrier.setAttribute("aria-hidden", "true");
  Object.assign(carrier.style, {
    position: "fixed", left: `${path.left}px`, top: `${path.top}px`, width: `${path.width}px`, height: `${path.height}px`,
    margin: "0", zIndex: "1000", pointerEvents: "none"
  });
  Object.assign(copy.style, { display: "block", width: "100%", height: "100%", margin: "0" });
  carrier.append(copy);
  doc.body.append(carrier);

  // Two animations on two boxes: the outer moves sideways (ease-in), the inner moves down, shrinks and fades
  // (ease-out). Their sum is a curve.
  const options = { duration, fill: "forwards" };
  const across = carrier.animate([{ transform: "translateX(0)" }, { transform: `translateX(${path.dx}px)` }],
    { ...options, easing: FLIGHT_EASE_X });
  const down = copy.animate([
    { transform: "translateY(0) scale(1)", opacity: 1 },
    { transform: `translateY(${path.dy}px) scale(${path.scale})`, opacity: 0.35 }
  ], { ...options, easing: FLIGHT_EASE_Y });
  const landed = Promise.all([across.finished, down.finished])
    .then(() => true, () => false)
    .finally(() => carrier.remove());
  return {
    landed,
    cancel() {
      across.cancel();
      down.cancel();
    }
  };
}

/**
 * Flies a 48px copy of a product picture (an img, or the "No image available" placeholder) to the header's cart icon:
 * the product page's "Add to cart" and the product card's (SCRUM-184). The flight starts from the picture when part of
 * it is on screen, otherwise from `button`. Returns flyTo's { landed, cancel }, or null when nothing flies.
 */
export function flyPicture({ picture, button = null, doc = globalThis.document }) {
  if (!picture || !doc) return null;
  let copy;
  if (picture.tagName === "IMG") {
    copy = doc.createElement("img");
    copy.src = picture.currentSrc || picture.src;
    copy.alt = "";
  } else {
    copy = picture.cloneNode(true);
    copy.removeAttribute?.("style");
  }
  copy.className = "fly-picture";
  const view = doc.defaultView;
  return flyTo({
    badge: "cart", copy, duration: PRODUCT_MOTION.cartFlight, size: CART_FLIGHT_SIZE, doc,
    fromRect: flightStart(picture.getBoundingClientRect(), button?.getBoundingClientRect(),
      { width: view?.innerWidth ?? 0, height: view?.innerHeight ?? 0 })
  });
}
