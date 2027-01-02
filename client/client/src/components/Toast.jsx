import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import "./toast.css";

const ToastContext = createContext(null);
const DURATION = 5000;
const MAX = 4;

const ICONS = {
  error: <path d="M12 8v5m0 3h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />,
  success: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  info: <path d="M12 11v5m0-8h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" />,
};

let nextId = 1;

let submitTick = 0;
const tickListeners = new Set();
if (typeof document !== "undefined") {
  document.addEventListener("submit", () => {
    setTimeout(() => {
      submitTick += 1;
      tickListeners.forEach((fn) => fn());
    }, 0);
  });
}
export function useSubmitTick() {
  return useSyncExternalStore(
    (cb) => {
      tickListeners.add(cb);
      return () => tickListeners.delete(cb);
    },
    () => submitTick,
    () => 0
  );
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const remove = useCallback((id) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback((kind, message) => {
    if (!message) return;
    setItems((list) => {
      const same = list.find((t) => t.kind === kind && t.message === message);
      if (same) return list.map((t) => (t === same ? { ...t, stamp: nextId++ } : t));
      return [...list, { id: nextId++, stamp: 0, kind, message }].slice(-MAX);
    });
  }, []);

  const stackRef = useRef(null);
  useEffect(() => {
    const el = stackRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    try {
      if (el.matches(":popover-open")) el.hidePopover();
      if (items.length) el.showPopover();
    } catch {
    }
  }, [items]);

  const api = useMemo(
    () => ({
      error: (m) => push("error", m),
      success: (m) => push("success", m),
      info: (m) => push("info", m),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-stack" popover="manual" ref={stackRef} aria-live="polite" aria-atomic="false">
        {items.map((t) => (
          <ToastItem key={t.id} toast={t} onClose={remove} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onClose }) {
  const [paused, setPaused] = useState(false);
  const left = useRef(DURATION);
  const startedAt = useRef(0);

  useEffect(() => {
    left.current = DURATION;
  }, [toast.stamp]);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const timer = setTimeout(() => onClose(toast.id), left.current);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(600, left.current - (Date.now() - startedAt.current));
    };
  }, [paused, toast.id, toast.stamp, onClose]);

  return (
    <div
      className={`toast ${toast.kind}`}
      role={toast.kind === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <svg className="toast-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONS[toast.kind]}
      </svg>
      <p className="toast-msg">{toast.message}</p>
      <button type="button" className="toast-x" onClick={() => onClose(toast.id)} aria-label="Dismiss">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      <span key={toast.stamp} className="toast-bar" style={{ animationDuration: `${DURATION}ms`, animationPlayState: paused ? "paused" : "running" }} />
    </div>
  );
}

export const useToast = () => useContext(ToastContext);