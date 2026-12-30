import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";

import { ApiError, errorText } from "../api/client";

export type LoadState<T> =
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean } // notFound: asking again won't help
  | { status: "ready"; data: T; outdated?: boolean }; // outdated: a newer version is on its way

type SetLoadState<T> = Dispatch<SetStateAction<LoadState<T>>>;

/**
 * Loads data for a page: "loading" until the reply comes, then "ready" or "error".
 *
 * `load` must keep its identity between renders (wrap it in useCallback), because a new `load`
 * means "load again". Two more things are returned:
 * - the setter, so a page can show a change at once, e.g. the group the server sent back after
 *   adding a member;
 * - `reload`, which asks the server again. Until the reply comes, the old data stays on the page
 *   but is marked `outdated`.
 */
export function useApiData<T>(load: () => Promise<T>): [LoadState<T>, SetLoadState<T>, () => void] {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setState({ status: "ready", data });
      },
      (error: unknown) => {
        if (!cancelled) {
          const notFound = error instanceof ApiError && error.status === 404;
          setState({ status: "error", message: errorText(error), notFound });
        }
      },
    );
    // If the page closes, or `load` or `reloads` changes, before the reply arrives, ignore that old reply.
    return () => {
      cancelled = true;
    };
  }, [load, reloads]);

  const reload = useCallback(() => {
    setState((old) => (old.status === "ready" ? { ...old, outdated: true } : { status: "loading" }));
    setReloads((count) => count + 1); // makes the effect above run again
  }, []);

  return [state, setState, reload];
}
