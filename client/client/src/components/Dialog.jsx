import { useEffect, useId, useRef, useState } from "react";
import { Alert } from "./Fields";

export function Dialog({ open, onClose, title, children, wide }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
        ref={ref}
        className={wide ? "dialog wide" : "dialog"}
        aria-labelledby={titleId}
        onClose={onClose}
        onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="dialog-body">
          <h2 id={titleId}>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel = "Confirm", danger, busy, error, requireText, onConfirm, onCancel }) {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (!open) setTyped("");
  }, [open]);
  const blocked = requireText ? typed.trim() !== requireText : false;

  return (
    <Dialog open={open} onClose={onCancel} title={title}>
      <div className="dialog-text">{children}</div>
      {requireText && (
        <div className="field">
          <label htmlFor="confirm-text">
            Type <strong>{requireText}</strong> to confirm
          </label>
          <input id="confirm-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
      )}
      <Alert message={error} />
      <div className="dialog-actions">
        <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={`btn ${danger ? "danger" : "primary"}`} onClick={onConfirm} disabled={busy || blocked}>
          {busy ? "Please wait…" : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}