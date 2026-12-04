// Motion constants of the admin panel (SCRUM-124). Components and CSS read their timings from here: the panel puts
// them on its root element as CSS custom properties (motionVars), so no duration is written twice.
// prefers-reduced-motion: reduce turns all of it off (CSS media query, and reducedMotion() for the JS timers).

/** The project's one entrance curve (DESIGN.md, Motion and reduced motion). */
export const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Durations and delays in milliseconds. */
export const MOTION = Object.freeze({
  sectionEnter: 220,     // a section's content: 8px from above, opacity 0 -> 1
  menuLine: 200,         // the 3px left line on a menu item
  kpiRise: 220,          // one KPI card rising in
  kpiStagger: 80,        // the gap between two KPI cards
  countUp: 700,          // a KPI value counting from 0
  shimmer: 1200,         // one pass of the skeleton gradient
  approveMorph: 200,     // the Approve button shrinking to a green circle
  approveTickDelay: 120, // before the tick starts to draw
  approveTickDraw: 250,  // the tick's stroke being drawn
  approveHold: 800,      // the approved row waits before it closes
  approveCollapse: 250,  // the row fading and closing
  chartReveal: 1100,     // the sales chart drawing in from the left (SCRUM-172)
  chartHover: 260        // the chart's crosshair, dots and numbers gliding to another day
});

/** The sales chart's reveal curve (SCRUM-172): slow start, fast middle, slow end. */
export const CHART_EASE = "cubic-bezier(0.85, 0, 0.15, 1)";

/** easeOutCubic for t in [0, 1]. */
export function easeOutCubic(t) {
  const clamped = Math.min(Math.max(t, 0), 1);
  return 1 - (1 - clamped) ** 3;
}

/**
 * The values `elapsed` ms into a glide of `duration` ms from `from` to `to` (objects of numbers with the same keys),
 * on easeOutCubic. Time-based, so a large amount settles exactly on time instead of creeping in like a per-frame lerp.
 */
export function tweenValues(from, to, elapsed, duration = MOTION.chartHover) {
  if (!(duration > 0) || elapsed >= duration) return { ...to };
  const t = easeOutCubic(elapsed / duration);
  return Object.fromEntries(Object.keys(to).map(key => [key, from[key] + (to[key] - from[key]) * t]));
}

/**
 * Glides from `from` to `to` with requestAnimationFrame and calls onUpdate(values) each frame; the last call is exactly
 * `to`. The clock starts at the call (`now`), not at the first frame. With reduced motion, no `from` or no frame
 * scheduler it calls onUpdate(to) once, at once. Returns a cancel function.
 */
export function startTween(from, to, onUpdate, {
  duration = MOTION.chartHover,
  reduced = false,
  now = () => globalThis.performance?.now() ?? Date.now(),
  requestFrame = globalThis.requestAnimationFrame?.bind(globalThis),
  cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis)
} = {}) {
  if (reduced || !from || typeof requestFrame !== "function") {
    onUpdate({ ...to });
    return () => {};
  }
  const start = now();
  let handle = null;
  let stopped = false;
  const frame = () => {
    if (stopped) return;
    const elapsed = now() - start;
    onUpdate(tweenValues(from, to, elapsed, duration));
    if (elapsed < duration) handle = requestFrame(frame);
  };
  handle = requestFrame(frame);
  return () => {
    stopped = true;
    if (handle !== null && typeof cancelFrame === "function") cancelFrame(handle);
  };
}

/** True when the visitor asked for reduced motion. False where there is no matchMedia (Node, old browsers). */
export function reducedMotion(view = globalThis) {
  return typeof view?.matchMedia === "function" && view.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The constants as CSS custom properties for a style prop, for example { "--admin-section-ms": "220ms" }. */
export function motionVars() {
  return {
    "--admin-ease": EASE_OUT,
    "--admin-section-ms": `${MOTION.sectionEnter}ms`,
    "--admin-menu-line-ms": `${MOTION.menuLine}ms`,
    "--admin-kpi-rise-ms": `${MOTION.kpiRise}ms`,
    "--admin-kpi-stagger-ms": `${MOTION.kpiStagger}ms`,
    "--admin-shimmer-ms": `${MOTION.shimmer}ms`,
    "--admin-approve-morph-ms": `${MOTION.approveMorph}ms`,
    "--admin-approve-tick-delay-ms": `${MOTION.approveTickDelay}ms`,
    "--admin-approve-tick-ms": `${MOTION.approveTickDraw}ms`,
    "--admin-approve-collapse-ms": `${MOTION.approveCollapse}ms`,
    "--admin-chart-reveal-ms": `${MOTION.chartReveal}ms`,
    "--admin-chart-ease": CHART_EASE
  };
}
