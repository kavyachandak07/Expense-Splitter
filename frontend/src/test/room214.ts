import type { GroupDetail } from "../api/types";
import { fakeApi } from "./fakeApi";
import { aman, renderApp, riya, startLoggedIn } from "./renderApp";

export const room214: GroupDetail = { id: 5, name: "Room 214", created_by_id: 2, members: [riya, aman] };

/** Logged in as Aman, looking at Room 214. It has no expenses unless the test's routes say so. */
export function openRoom214(extraRoutes: Parameters<typeof fakeApi>[0] = {}) {
  startLoggedIn();
  const api = fakeApi({
    "GET /auth/me": { body: aman },
    "GET /groups/5": { body: room214 },
    "GET /groups/5/expenses": { body: [] },
    ...extraRoutes,
  });
  const { user } = renderApp("/groups/5");
  return { api, user };
}
