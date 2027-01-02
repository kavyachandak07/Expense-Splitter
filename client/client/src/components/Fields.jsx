import { useEffect, useState } from "react";
import { useSubmitTick, useToast } from "./Toast";

export function TextField({ id, label, hint, ...inputProps }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} name={id} {...inputProps} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function PasswordField({ id, label, hint, ...inputProps }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input id={id} name={id} type={shown ? "text" : "password"} {...inputProps} />
        <button type="button" className="toggle" onClick={() => setShown((s) => !s)} aria-pressed={shown}>
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Alert({ message, kind = "error" }) {
  const toast = useToast();
  const tick = useSubmitTick();

  useEffect(() => {
    if (toast && message) toast[kind === "success" ? "success" : kind === "info" ? "info" : "error"](message);
  }, [message, kind, kind === "error" ? tick : 0]);

  if (toast) return null;

  return (
    <div className={message ? `alert ${kind}` : "alert-slot"} role={kind === "error" ? "alert" : "status"} aria-live="polite">
      {message}
    </div>
  );
}