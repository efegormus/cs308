import test from "node:test";
import assert from "node:assert/strict";
import { CHART_EASE, MOTION, startTween, tweenValues } from "./motion.js";

test("the chart's timings and reveal curve", () => {
  assert.equal(MOTION.chartReveal, 1100);
  assert.equal(MOTION.chartHover, 260);
  assert.equal(CHART_EASE, "cubic-bezier(0.85, 0, 0.15, 1)");
});

test("a tween follows easeOutCubic over time and lands exactly on the target", () => {
  const from = { x: 0, revenue: 0 };
  const to = { x: 100, revenue: 1077500 };
  assert.deepEqual(tweenValues(from, to, 0, 260), from);
  assert.deepEqual(tweenValues(from, to, 130, 260), { x: 87.5, revenue: 942812.5 });
  assert.deepEqual(tweenValues(from, to, 260, 260), to);
  assert.deepEqual(tweenValues(from, to, 999, 260), to);
  assert.deepEqual(tweenValues(from, to, 10, 0), to);
});

test("large amounts settle on time, unlike a per-frame lerp", () => {
  // Even a jump of millions is exact at 260ms; a lerp that closes 20% per frame would still be off after 16 frames.
  const done = tweenValues({ v: 0 }, { v: 9_999_999 }, 260, 260);
  assert.equal(done.v, 9_999_999);
});

// A fake clock and frame queue.
function fakeTime() {
  let time = 0;
  let queued = null;
  return {
    now: () => time,
    requestFrame: callback => { queued = callback; return 1; },
    cancelFrame: () => { queued = null; },
    advance(ms) { time += ms; const callback = queued; queued = null; callback?.(time); },
    get pending() { return queued !== null; }
  };
}

test("startTween is time-based from the call and ends with the exact target", () => {
  const clock = fakeTime();
  const seen = [];
  startTween({ x: 0 }, { x: 10 }, values => seen.push(values.x), clock);
  clock.advance(130);
  clock.advance(130);
  assert.equal(clock.pending, false);
  assert.deepEqual(seen, [8.75, 10]);
});

test("startTween is instant with reduced motion or without a start, and can be cancelled", () => {
  const clock = fakeTime();
  const seen = [];
  startTween({ x: 0 }, { x: 10 }, values => seen.push(values.x), { ...clock, reduced: true });
  startTween(null, { x: 5 }, values => seen.push(values.x), clock);
  assert.deepEqual(seen, [10, 5]);
  const cancel = startTween({ x: 0 }, { x: 10 }, values => seen.push(values.x), clock);
  cancel();
  clock.advance(100);
  assert.deepEqual(seen, [10, 5]);
});
