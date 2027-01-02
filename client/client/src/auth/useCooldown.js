import { useCallback, useEffect, useState } from "react";

export default function useCooldown(initial = 0) {
  const [left, setLeft] = useState(initial);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const start = useCallback((seconds = 60) => setLeft(seconds), []);
  return [left, start];
}
