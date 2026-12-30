import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { fetchMe, login as loginRequest, signup as signupRequest } from "../api/auth";
import { ApiError, setUnauthorizedHandler } from "../api/client";
import type { User } from "../api/types";
import { AuthContext, type AuthContextValue, type AuthState } from "./authContext";
import { clearToken, loadToken, onTokenChangedElsewhere, saveToken } from "./tokenStorage";

/** A saved token means "maybe logged in": check it with the server before trusting it. */
function initialState(): AuthState {
  return loadToken() ? { status: "checking" } : { status: "signed-out" };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initialState);

  const logout = useCallback(() => {
    clearToken();
    setState({ status: "signed-out" });
  }, []);

  // Any request that comes back 401 with our token means the token is dead: log out.
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Somebody logged in or out in another tab: start again with the token that is there now.
  // Otherwise this page would still say "Aman" while everything it saves is saved as Riya.
  useEffect(() => onTokenChangedElsewhere(() => setState(initialState())), []);

  // On page load with a saved token, ask the server whose token it is.
  useEffect(() => {
    if (state.status !== "checking") {
      return;
    }
    let cancelled = false;
    fetchMe().then(
      (user) => {
        if (!cancelled) setState({ status: "signed-in", user });
      },
      (error: unknown) => {
        if (cancelled) return;
        // A 401 has already logged us out (see above). Anything else, keep the token and let
        // the person retry: being offline for a moment shouldn't throw away their login.
        if (!(error instanceof ApiError && error.status === 401)) {
          setState({ status: "unreachable" });
        }
      },
    );
    return () => {
      cancelled = true; // React may run this effect twice in development; ignore the stale reply
    };
  }, [state]); // not state.status: a second token during the check must be checked as well

  const login = useCallback(async (email: string, password: string) => {
    saveToken(await loginRequest(email, password));
    try {
      const user = await fetchMe();
      setState({ status: "signed-in", user });
    } catch (error) {
      clearToken(); // half logged in is worse than not logged in: start again cleanly
      throw error;
    }
  }, []);

  const signup = useCallback(
    async (name: string, email: string, password: string) => {
      await signupRequest(name, email, password);
      await login(email, password); // nobody wants to type the password twice
    },
    [login],
  );

  const retry = useCallback(() => setState({ status: "checking" }), []);

  const updateUser = useCallback((user: User) => setState({ status: "signed-in", user }), []);

  const value = useMemo<AuthContextValue>(
    () => ({ state, login, signup, logout, retry, updateUser }),
    [state, login, signup, logout, retry, updateUser],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}
