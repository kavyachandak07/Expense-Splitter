import { useEffect, useState } from "react";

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
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(true);
    if (!message) return undefined;
    const timer = setTimeout(() => setVisible(false), 5000);
    return () => clearTimeout(timer);
  }, [message]);

  const show = Boolean(message) && visible;
  return (
    <div className={show ? `alert ${kind}` : "alert-slot"} role={kind === "error" ? "alert" : "status"} aria-live="polite">
      {show ? message : ""}
    </div>
  );
}
