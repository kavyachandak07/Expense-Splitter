import { useState } from "react";

// The first click asks, the second click does it.
export default function ConfirmButton({ children, question = "Sure?", onConfirm, className = "link-btn danger" }) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking) onConfirm();
        setAsking(!asking);
      }}
    >
      {asking ? question : children}
    </button>
  );
}
