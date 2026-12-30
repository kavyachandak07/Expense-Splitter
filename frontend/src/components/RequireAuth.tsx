import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";

import { useAuth } from "../auth/authContext";
import { SlowServerHint } from "./SlowServerHint";
import { Button } from "./ui";

/**
 * Wraps every page that needs a login. Signed out: go to /login, remembering where you were
 * going, so login can bring you back there.
 */
export function RequireAuth() {
  const { state, retry } = useAuth();
  const location = useLocation();

  switch (state.status) {
    case "checking":
      return (
        <FullPageMessage>
          <p>Loading…</p>
          <SlowServerHint />
        </FullPageMessage>
      );
    case "unreachable":
      return (
        <FullPageMessage>
          <p className="mb-4">Can't reach the server right now.</p>
          <Button onClick={retry}>Try again</Button>
        </FullPageMessage>
      );
    case "signed-out":
      return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    case "signed-in":
      return <Outlet />; // the page that was asked for
  }
}

function FullPageMessage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen flex-col items-center justify-center p-4 text-slate-600">{children}</div>;
}
