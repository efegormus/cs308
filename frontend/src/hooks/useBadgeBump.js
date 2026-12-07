import { useEffect, useRef, useState } from "react";
import { countBadgeBumps } from "../lib/site-header.js";

// A number that goes up each time a shown count changes (SCRUM-196). The header keys the count bubble on it, so the
// bump animation plays again; 0 means "never bumped", so the first load does not bump.
export function useBadgeBump(count) {
  const previous = useRef(count);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (countBadgeBumps(previous.current, count)) setBump(value => value + 1);
    previous.current = count;
  }, [count]);
  return bump;
}
