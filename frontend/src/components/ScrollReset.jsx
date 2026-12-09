import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";
import { shouldResetScroll } from "../lib/scroll-reset.js";

// Renders nothing. Mounted once inside the router: it scrolls to the top when the path changes (SCRUM-211).
export default function ScrollReset() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const previous = useRef(null);
  useEffect(() => {
    if (shouldResetScroll({ previous: previous.current, next: location, navigationType })) window.scrollTo(0, 0);
    previous.current = location;
  }, [location, navigationType]);
  return null;
}
