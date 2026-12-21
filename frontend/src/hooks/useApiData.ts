import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

import { errorText } from "../api/client";

export type LoadState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

/**
 * Loads data for a page: "loading" until the reply comes, then "ready" or "error".
 *
 * `load` must keep its identity between renders (wrap it in useCallback), because a new `load`
 * means "load again". The setter is returned so a page can show a change at once, e.g. the
 * group the server sent back after adding a member.
 */
export function useApiData<T>(load: () => Promise<T>): [LoadState<T>, Dispatch<SetStateAction<LoadState<T>>>] {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setState({ status: "ready", data });
      },
      (error: unknown) => {
        if (!cancelled) setState({ status: "error", message: errorText(error) });
      },
    );
    // If the page closes, or `load` changes, before the reply arrives, ignore that old reply.
    return () => {
      cancelled = true;
    };
  }, [load]);

  return [state, setState];
}
