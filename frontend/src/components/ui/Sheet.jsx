import { useId } from "react";
import { useDialog } from "./useDialog.js";
import "./Sheet.css";

// Side sheet (SCRUM-172): a dialog that slides in from the right, 400px wide, full screen up to 600px. It is the Modal
// with another frame: the same <dialog> behaviour (useDialog.js: focus trap, Escape, backdrop click, focus back to the
// opener), a title with a close button, a body that scrolls, and `footer` for the actions, pinned to the bottom.
export default function Sheet({ open, onClose, title, children, footer, closeLabel = "Close", className = "" }) {
  const titleId = useId();
  const { props } = useDialog(open, onClose, "ui-sheet-close");

  return (
    <dialog {...props} className={className ? `ui-sheet ${className}` : "ui-sheet"} aria-labelledby={titleId}>
      {open && <div className="ui-sheet-panel">
        <header className="ui-sheet-head">
          <h2 id={titleId} className="ui-sheet-title">{title}</h2>
          <button type="button" className="ui-sheet-close" aria-label={closeLabel} onClick={() => onClose?.()}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="ui-sheet-body">{children}</div>
        {footer && <div className="ui-sheet-footer">{footer}</div>}
      </div>}
    </dialog>
  );
}
