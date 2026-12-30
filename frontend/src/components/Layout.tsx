import { Link, Outlet } from "react-router";

import { useAuth, useCurrentUser } from "../auth/authContext";

/** The header and page width shared by every logged-in page. Built for a phone screen first. */
export function Layout() {
  const user = useCurrentUser();
  const { logout } = useAuth();

  return (
    <div className="min-h-screen">
      <header className="bg-teal-700 text-white shadow">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-2">
          <Link to="/" className="flex min-h-11 items-center text-lg font-bold">
            HostelSplit
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link to="/account" className="max-w-[9rem] truncate py-3 underline-offset-2 hover:underline" title="Your account">
              {user.name}
            </Link>
            <button onClick={logout} className="min-h-11 shrink-0 rounded-md border border-white/40 px-3 hover:bg-white/10">
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-4">
        <Outlet />
      </main>
    </div>
  );
}
