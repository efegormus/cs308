import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PRODUCT_TRANSITION, productPageReady, shouldTransition, startProductTransition, transitionClassLife, transitionName,
  TRANSITION_CLASS
} from "./product-transition.js";

// SCRUM-184: the move from a product card to its product page.
const click = (extra = {}) => ({
  button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false,
  preventDefault() { this.defaultPrevented = true; }, ...extra
});
const able = { supported: true, reduced: false };

test("only a plain left click moves with a transition", () => {
  assert.equal(shouldTransition(click(), able), true);
  for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) {
    assert.equal(shouldTransition(click({ [key]: true }), able), false, key);
  }
  assert.equal(shouldTransition(click({ button: 1 }), able), false, "middle click opens a tab");
  assert.equal(shouldTransition(click({ defaultPrevented: true }), able), false);
  assert.equal(shouldTransition(click(), { supported: false, reduced: false }), false, "no startViewTransition");
  assert.equal(shouldTransition(click(), { supported: true, reduced: true }), false, "reduced motion");
  assert.equal(shouldTransition(null, able), false);
});

test("the name is product-image-<id>, the page's picture's name", () => {
  assert.equal(transitionName(42), "product-image-42");
});

test("the html class stays until the last of the six items has risen", () => {
  assert.equal(transitionClassLife(), 380 + 5 * 90 + 420);
  assert.equal(transitionClassLife({ ...PRODUCT_TRANSITION, riseSteps: 1, riseDuration: 100 }), PRODUCT_TRANSITION.group);
});

// A page with startViewTransition: it runs the update at once, like the browser after it took the old picture.
function fakeDocument({ reduced = false, supported = true } = {}) {
  const classes = new Set();
  const doc = {
    defaultView: { matchMedia: () => ({ matches: reduced }) },
    documentElement: { classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) } },
    classes
  };
  if (supported) {
    doc.startViewTransition = update => {
      const updateCallbackDone = Promise.resolve().then(update);
      doc.lastUpdate = updateCallbackDone;
      return { updateCallbackDone, finished: updateCallbackDone.then(() => new Promise(resolve => { doc.finish = resolve; })) };
    };
  }
  return doc;
}
function fakeTimers() {
  const timers = [];
  return {
    timers,
    wait: (run, ms) => { const timer = { run, ms, stopped: false }; timers.push(timer); return timer; },
    stopWait: timer => { if (timer) timer.stopped = true; },
    fire: ms => timers.filter(timer => timer.ms === ms && !timer.stopped).forEach(timer => { timer.stopped = true; timer.run(); })
  };
}

test("a plain click names the clicked picture, sets the class and navigates inside the transition", async () => {
  const doc = fakeDocument();
  const time = fakeTimers();
  const picture = { style: {} };
  const event = click();
  let navigated = 0;
  const started = startProductTransition({ event, id: 5, picture, navigate: () => { navigated += 1; }, doc, ...time });
  assert.equal(started, true);
  assert.equal(event.defaultPrevented, true, "the link's own navigation is replaced");
  assert.equal(picture.style.viewTransitionName, "product-image-5");
  assert.ok(doc.classes.has(TRANSITION_CLASS));
  await Promise.resolve();
  assert.equal(navigated, 1);

  // The browser waits until the product page says it is drawn.
  let updated = false;
  void doc.lastUpdate.then(() => { updated = true; });
  await Promise.resolve();
  assert.equal(updated, false);
  productPageReady(6);
  await Promise.resolve();
  assert.equal(updated, false, "another product's page does not end the wait");
  productPageReady(5);
  await doc.lastUpdate;
  assert.equal(time.timers.find(timer => timer.ms === PRODUCT_TRANSITION.readyTimeout).stopped, true);

  // The class goes when the items have risen; the card's name when the transition ends.
  await Promise.resolve();
  time.fire(transitionClassLife());
  assert.equal(doc.classes.has(TRANSITION_CLASS), false);
  doc.finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(picture.style.viewTransitionName, "");
});

test("a page that never comes ends the wait, and the card's name goes after 1.5s", async () => {
  const doc = fakeDocument();
  const time = fakeTimers();
  const picture = { style: {} };
  startProductTransition({ event: click(), id: 8, picture, navigate: () => {}, doc, ...time });
  await Promise.resolve();
  time.fire(PRODUCT_TRANSITION.readyTimeout);
  await doc.lastUpdate;
  time.fire(PRODUCT_TRANSITION.nameLife);
  assert.equal(picture.style.viewTransitionName, "");
});

test("reduced motion, no API or a modified click: no name, no class, a normal link", () => {
  for (const [doc, event] of [
    [fakeDocument({ reduced: true }), click()],
    [fakeDocument({ supported: false }), click()],
    [fakeDocument(), click({ ctrlKey: true })]
  ]) {
    const picture = { style: {} };
    const started = startProductTransition({ event, id: 5, picture, navigate: () => assert.fail("no navigation"), doc, ...fakeTimers() });
    assert.equal(started, false);
    assert.equal(event.defaultPrevented, false);
    assert.equal(picture.style.viewTransitionName, undefined);
    assert.equal(doc.classes.size, 0);
  }
});

test("the CSS uses PRODUCT_TRANSITION's numbers, only under html.product-transition", () => {
  const css = readFileSync(new URL("../styles/product-transition.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const t = PRODUCT_TRANSITION;
  assert.match(css, new RegExp(`html\\.${TRANSITION_CLASS}::view-transition-group\\(\\*\\) \\{\\s*animation-duration: ${t.group}ms;\\s*animation-timing-function: cubic-bezier\\(0\\.65, 0, 0\\.35, 1\\);`));
  assert.match(css, new RegExp(`::view-transition-old\\(root\\) \\{ animation: product-transition-out ${t.oldFade}ms`));
  assert.match(css, new RegExp(`animation: product-rise ${t.riseDuration}ms`));
  assert.match(css, new RegExp(`animation-delay: calc\\(${t.riseDelay}ms \\+ var\\(--rise-step\\) \\* ${t.riseGap}ms\\)`));
  assert.match(css, new RegExp(`@keyframes product-rise \\{ from \\{ opacity: 0; transform: translateY\\(${t.riseDistance}px\\); \\} \\}`));
  const steps = [...css.matchAll(/--rise-step: (\d+);/g)].map(match => Number(match[1]));
  assert.equal(Math.max(...steps) + 1, t.riseSteps);
  // Every animated rule outside the reduced-motion block sits under the class, so a page opened from a URL never moves.
  const outside = css.replace(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\}\s*$/, "");
  for (const rule of outside.match(/[^{}]+\{[^{}]*animation[^{}]*\}/g)) {
    assert.match(rule.trim(), /^html\.product-transition/, rule);
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*animation: none;/);
});
