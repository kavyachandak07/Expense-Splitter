import { useEffect, useState } from "react";

const PATIENCE_MS = 5000;

/**
 * Show this while waiting for the first reply of a visit. For five seconds it says nothing. After
 * that the free server was probably asleep, and it helps to know that waiting is the right thing.
 */
export function SlowServerHint() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), PATIENCE_MS);
    return () => clearTimeout(timer); // the reply came first: this component is gone
  }, []);

  if (!slow) return null;
  return (
    <p role="status" className="mt-3 text-center text-sm text-slate-600">
      The server sleeps when nobody uses it, and is waking up now. This can take about a minute.
    </p>
  );
}
