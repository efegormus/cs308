// Plain JavaScript React elements keep these components testable with the Node runner.
import { createElement as h } from "react";
import { normalizeRequestError } from "../lib/request-errors.js";

export function LoadingState({ label = "Loading…" } = {}) {
  return h("div", {
    className: "request-state request-state--loading", role: "status", "aria-live": "polite", "aria-atomic": true
  }, label);
}

// message replaces the generic sentence for the error's status with a caller-owned one (never server text).
export function ErrorState({ error, onRetry, retrying = false, message } = {}) {
  if (!error) return null;
  const safe = normalizeRequestError(error);
  if (safe.kind === "cancelled") return null;
  return h("div", { className: "request-state request-state--error", role: "alert", "aria-atomic": true },
    h("p", null, typeof message === "string" && message !== "" ? message : safe.message),
    // The shared secondary Button's classes (ui/Button.css, loaded by the header); this file stays plain JavaScript.
    typeof onRetry === "function" && h("button", {
      type: "button", className: "ui-button ui-button--secondary", onClick: onRetry, disabled: retrying
    }, "Try again")
  );
}

// Placeholder cards while a list loads (SCRUM-178). The label is announced and shown; the grey bars are decoration.
export function SkeletonState({ label = "Loading…", rows = 2 } = {}) {
  return h("div", { className: "request-state request-state--skeleton", role: "status", "aria-live": "polite", "aria-busy": true },
    h("div", { className: "skeleton-rows", "aria-hidden": true },
      Array.from({ length: rows }, (_, index) => h("div", { key: index, className: "skeleton-row" },
        h("span", { className: "skeleton-bar skeleton-bar--title" }), h("span", { className: "skeleton-bar skeleton-bar--text" })))),
    h("p", { className: "skeleton-label" }, label));
}

// A list with nothing in it yet: an optional decorative icon, a title, one line of help and an optional action (a link or a button element).
export function EmptyState({ title, children, action, icon } = {}) {
  return h("div", { className: "request-state request-state--empty", role: "status" },
    icon && h("span", { className: "empty-icon", "aria-hidden": true }, icon),
    h("p", { className: "empty-title" }, title),
    children && h("p", { className: "empty-text" }, children),
    action);
}
