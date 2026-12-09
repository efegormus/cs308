import { reducedMotion } from "./motion.js";

// The calm move from a product card to its product page (SCRUM-184). The card's picture grows into the page's large
// picture with the View Transitions API: both carry view-transition-name product-image-<id> at the moment the browser
// takes its pictures, and nothing else does. The page's picture has the name always (ProductDetail); a card gets it
// only when it is clicked, and loses it again, because the home page's Deals and Popular can show the same product
// and two elements with one name make the browser drop the transition.
//
// The app uses the declarative <BrowserRouter>, where react-router's <Link viewTransition> does nothing (it is a data
// router option), so the card starts the transition itself: document.startViewTransition(update), where update
// navigates and waits until ProductPage has drawn the product (productPageReady, called from its useLayoutEffect after
// it scrolled to the top). The CSS lives under html.product-transition (styles/product-transition.css), a class that is
// set at the click and removed when the page's items have risen in.

/** Durations and distances of the move (milliseconds and pixels). The CSS uses the same numbers; a test compares them. */
export const PRODUCT_TRANSITION = Object.freeze({
  group: 650,        // the picture's move and resize, cubic-bezier(.65, 0, .35, 1)
  oldFade: 300,      // the old page fades out
  riseDelay: 380,    // the product page's items start rising after this
  riseGap: 90,       // between two items
  riseDuration: 420, // one item rising
  riseDistance: 16,  // from this far below
  riseSteps: 6,      // category, title, description, price and actions, At a glance, reviews
  nameLife: 1500,    // the card's name is removed after this even when the page never came
  readyTimeout: 1000 // the browser keeps the old picture at most this long while the page loads
});

export const TRANSITION_CLASS = "product-transition";

export const transitionName = id => `product-image-${id}`;

/**
 * Whether a click on a card's link should move with a transition: a plain left click (no Ctrl, Shift, Alt or Meta,
 * which open tabs and windows), not already handled, in a browser with startViewTransition and without reduced motion.
 */
export function shouldTransition(event, { supported, reduced }) {
  if (!supported || reduced || !event || event.defaultPrevented) return false;
  if (event.button !== 0) return false;
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

/** How long html.product-transition stays after the page is drawn: until the last item has risen. */
export function transitionClassLife(t = PRODUCT_TRANSITION) {
  return Math.max(t.group, t.riseDelay + (t.riseSteps - 1) * t.riseGap + t.riseDuration);
}

// The transition waiting for its product page: { id, done }.
let waiting = null;

/** ProductPage calls this once it has drawn product `id` (and scrolled to the top); the browser then takes the new picture. */
export function productPageReady(id) {
  if (waiting && waiting.id === id) waiting.done();
}

/**
 * Moves to the product page with a transition when `event` allows it. `picture` is the card's picture (img or
 * placeholder) shown at the click and `navigate` goes to the page. Returns false, and does nothing, when the click
 * should be a plain one; the link then navigates as usual.
 */
export function startProductTransition({ event, id, picture, navigate, doc = globalThis.document,
  wait = globalThis.setTimeout, stopWait = globalThis.clearTimeout }) {
  const supported = typeof doc?.startViewTransition === "function";
  if (!picture || !shouldTransition(event, { supported, reduced: reducedMotion(doc?.defaultView) })) return false;
  event.preventDefault();
  const name = transitionName(id);
  const root = doc.documentElement;
  picture.style.viewTransitionName = name;
  root.classList.add(TRANSITION_CLASS);
  const clearName = () => {
    if (picture.style.viewTransitionName === name) picture.style.viewTransitionName = "";
  };
  const clearClass = () => root.classList.remove(TRANSITION_CLASS);
  wait(clearName, PRODUCT_TRANSITION.nameLife);

  const transition = doc.startViewTransition(() => new Promise(resolve => {
    let timer = null;
    const entry = {
      id,
      done() {
        if (waiting === entry) waiting = null;
        stopWait(timer);
        resolve();
      }
    };
    waiting = entry;
    timer = wait(entry.done, PRODUCT_TRANSITION.readyTimeout);
    navigate();
  }));
  void transition.finished.finally(clearName).catch(() => {});
  transition.updateCallbackDone.then(
    () => wait(clearClass, transitionClassLife()),
    clearClass
  );
  return true;
}
