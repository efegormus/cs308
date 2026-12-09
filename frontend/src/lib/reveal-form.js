// Opening a form for editing (SCRUM-211): scroll its top (heading and first field) into view, below the sticky
// header, and move the keyboard focus to its first field, so a sighted shopper sees where to type and a screen reader
// starts on the form instead of the Edit button it came from.
// form is the <form> element (or null when it is not on the page); the first field is the first input, select or textarea.

/** Returns true when the form was found and revealed. */
export function revealForm(form) {
  if (!form || typeof form.scrollIntoView !== "function") return false;
  form.scrollIntoView({ block: "start" });
  form.querySelector?.("input:not([disabled]), select:not([disabled]), textarea:not([disabled])")?.focus({ preventScroll: true });
  return true;
}
