// The behaviour Modal and Sheet share (SCRUM-134, SCRUM-172), built on <dialog>.showModal(), so the page behind is
// inert. The parent owns `open` and closes it in onClose, which runs on Escape and on a click on the backdrop. Tab and
// Shift+Tab stay inside the dialog, the first field or action gets focus (the close button only when there is nothing
// else), and focus goes back to the element that opened it. Returns the ref and the props for the <dialog>.
import { useEffect, useRef } from "react";
import { FOCUSABLE, isBackdropClick, nextFocusIndex } from "./modal-focus.js";

export function useDialog(open, onClose, closeClass) {
  const dialog = useRef(null);
  const opener = useRef(null);
  const pressTarget = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return undefined;
    if (open && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
      const focusable = [...element.querySelectorAll(FOCUSABLE)];
      (focusable.find(item => !item.classList.contains(closeClass)) ?? focusable[0] ?? element).focus();
    } else if (!open && element.open) {
      element.close();
    }
    if (open) return undefined;
    // Back to the opener once the dialog is shut, when it is still on the page.
    const back = opener.current;
    opener.current = null;
    if (back && back.isConnected && typeof back.focus === "function") back.focus();
    return undefined;
  }, [open, closeClass]);

  // Unmounting while open: close it so the page is not left inert, and give the focus back.
  useEffect(() => () => {
    const element = dialog.current;
    if (element?.open) element.close();
    if (opener.current?.isConnected) opener.current.focus();
  }, []);

  function onKeyDown(event) {
    if (event.key !== "Tab") return;
    const focusable = [...dialog.current.querySelectorAll(FOCUSABLE)].filter(item => item.getClientRects().length > 0);
    const next = nextFocusIndex(focusable.length, focusable.indexOf(document.activeElement), event.shiftKey);
    event.preventDefault();
    (next === -1 ? dialog.current : focusable[next]).focus();
  }

  return {
    ref: dialog,
    props: {
      ref: dialog, "aria-modal": "true", onKeyDown,
      // Escape fires "cancel": keep the dialog open and let the parent close it, so its state stays the truth.
      onCancel: event => { event.preventDefault(); onClose?.(); },
      onPointerDown: event => { pressTarget.current = event.target; },
      onClick: event => { if (isBackdropClick(dialog.current, pressTarget.current, event.target)) onClose?.(); }
    }
  };
}
