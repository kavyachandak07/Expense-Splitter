/**
 * Who is logged in, shared with every page through React context.
 *
 * The provider component lives in AuthProvider.tsx. They are separate files because Vite's
 * fast refresh only works for files that export components and nothing else.
 */

import { createContext, useContext } from "react";

import type { User } from "../api/types";

export type AuthState =
  | { status: "checking" } // a token was saved; asking the server whose it is
  | { status: "unreachable" } // a token was saved, but the server didn't answer
  | { status: "signed-out" }
  | { status: "signed-in"; user: User };

export interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  retry: () => void;
  /** Replaces the logged-in user after they changed something about themselves. */
  updateUser: (user: User) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return value;
}

/** For pages behind <RequireAuth>, where someone is always logged in. */
export function useCurrentUser(): User {
  const { state } = useAuth();
  if (state.status !== "signed-in") {
    throw new Error("useCurrentUser must be used on a page behind <RequireAuth>");
  }
  return state.user;
}
