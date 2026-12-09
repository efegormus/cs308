import { useEffect, useRef, useState } from "react";
import { countBadgeBumps } from "../lib/site-header.js";
import { BADGE_BUMP_EVENT, badgeHeld } from "../lib/fly.js";

// A number that goes up each time a count bubble should bump (SCRUM-196). The header keys the bubble on it, so the
// bump animation plays again; 0 means "never bumped", so the first load does not bump.
// `badge` names the bubble ("cart" or "wishlist"): a flight landing on it bumps it (SCRUM-185, BADGE_BUMP_EVENT), and
// while a flight is on its way a count change does not bump it, so it bumps once. bumpOnChange: false bumps only on a
// landing (the cart, whose count was never animated).
export function useBadgeBump(count, badge, { bumpOnChange = true } = {}) {
  const previous = useRef(count);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    if (!badge) return undefined;
    const onBump = event => { if (event.detail?.badge === badge) setBump(value => value + 1); };
    window.addEventListener(BADGE_BUMP_EVENT, onBump);
    return () => window.removeEventListener(BADGE_BUMP_EVENT, onBump);
  }, [badge]);

  useEffect(() => {
    if (bumpOnChange && !(badge && badgeHeld(badge)) && countBadgeBumps(previous.current, count)) setBump(value => value + 1);
    previous.current = count;
  }, [count, badge, bumpOnChange]);

  return bump;
}
