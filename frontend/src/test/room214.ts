import type { Balances, GroupDetail } from "../api/types";
import { fakeApi } from "./fakeApi";
import { aman, renderApp, riya, startLoggedIn } from "./renderApp";

export const room214: GroupDetail = { id: 5, name: "Room 214", created_by_id: 2, members: [riya, aman] };

export const allSettled: Balances = {
  members: [
    { user_id: aman.id, net_paise: 0 },
    { user_id: riya.id, net_paise: 0 },
  ],
  debts: [],
  settle_up: [],
};

/** What opening the group page asks for. A brand new group: no expenses, no payments, no bill scan. */
export const room214Routes = {
  "GET /groups/5": { body: room214 },
  "GET /groups/5/expenses": { body: [] },
  "GET /groups/5/balances": { body: allSettled },
  "GET /groups/5/settlements": { body: [] },
  "GET /groups/5/activity": { body: [] },
  "GET /features": { body: { bill_scan: false } },
};

/** Logged in as Aman, looking at Room 214, with any other replies the test needs. */
export function openRoom214(extraRoutes: Parameters<typeof fakeApi>[0] = {}) {
  startLoggedIn();
  const api = fakeApi({
    "GET /auth/me": { body: aman },
    ...room214Routes,
    ...extraRoutes,
  });
  const { user } = renderApp("/groups/5");
  return { api, user };
}
