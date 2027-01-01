import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client.js";

// Load data for a page: const { data, error, reload } = useApi("/home")
export function useApi(path) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api(path).then(
      (data) => !cancelled && setState({ path, data, error: null }),
      (err) => !cancelled && setState({ path, data: null, error: err.message })
    );
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}
