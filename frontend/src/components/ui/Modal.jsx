import { useId } from "react";
import { useDialog } from "./useDialog.js";
import "./Modal.css";

// Modal dialog (DESIGN.md, Components > Modal). Built on <dialog>.showModal(), so the page behind is inert. The parent
// owns `open` and closes it in onClose, which runs on the close button, Escape and a click on the backdrop. Tab and
// Shift+Tab stay inside the dialog, and focus goes back to the element that opened it. `footer` holds the actions.
// The dialog behaviour is shared with Sheet (useDialog.js).
export default function Modal({ open, onClose, title, children, footer, closeLabel = "Close", className = "" }) {
  const titleId = useId();
  const { props } = useDialog(open, onClose, "ui-modal-close");

  return (
    <dialog {...props} className={className ? `ui-modal ${className}` : "ui-modal"} aria-labelledby={titleId}>
      {open && <div className="ui-modal-panel">
        <header className="ui-modal-head">
          <h2 id={titleId} className="ui-modal-title">{title}</h2>
          <button type="button" className="ui-modal-close" aria-label={closeLabel} onClick={() => onClose?.()}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>}
    </dialog>
  );
}
