// Where a new page starts (SCRUM-211). A single-page app keeps the old scroll position when the route changes, so
// "Continue shopping" on the order confirmation opened the product list halfway down the page.

/** True when a navigation should put the new page at the top: a link or redirect to another path, not Back/Forward
 * (the browser restores the old position), not a link to an anchor on the page, not the first render, and not a change
 * of only the query string (filters and sorting keep the shopper where they are). */
export function shouldResetScroll({ previous, next, navigationType } = {}) {
  if (!previous || !next) return false;
  if (navigationType === "POP") return false;
  if (next.hash) return false;
  return previous.pathname !== next.pathname;
}
