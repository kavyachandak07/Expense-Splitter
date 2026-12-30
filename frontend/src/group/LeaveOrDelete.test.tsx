import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Balances } from "../api/types";
import { aman, karan, riya } from "../test/renderApp";
import { allSettled, openRoom214, room214 } from "../test/room214";

const amansGroup = { ...room214, created_by_id: aman.id };
const riyaOwes: Balances = {
  members: [
    { user_id: aman.id, net_paise: 0 },
    { user_id: riya.id, net_paise: -500 },
    { user_id: karan.id, net_paise: 500 },
  ],
  debts: [],
  settle_up: [],
};

function answerConfirm(answer: boolean) {
  const confirm = vi.fn(() => answer);
  vi.stubGlobal("confirm", confirm);
  return confirm;
}

describe("leaving and deleting a group", () => {
  it("lets me leave a friend's group and takes me back to my groups", async () => {
    answerConfirm(true);
    const { api, user } = openRoom214({
      "DELETE /groups/5/members/me": { status: 204 },
      "GET /groups": { body: [] },
    });

    const button = await screen.findByRole("button", { name: "Leave group" });
    await waitFor(() => expect(button).toBeEnabled()); // once the balances are there
    await user.click(button);

    expect(await screen.findByText("No groups yet.")).toBeInTheDocument();
    expect(api.lastChange()).toMatchObject({ method: "DELETE", path: "/groups/5/members/me" });
    expect(screen.queryByRole("button", { name: "Delete group" })).not.toBeInTheDocument();
  });

  it("offers Delete to the creator, and does nothing without a yes", async () => {
    const confirm = answerConfirm(false);
    const { api, user } = openRoom214({ "GET /groups/5": { body: amansGroup } });

    const button = await screen.findByRole("button", { name: "Delete group" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("can't be undone"));
    expect(api.lastChange()).toBeUndefined();
  });

  it("deletes the group after a yes", async () => {
    answerConfirm(true);
    const { api, user } = openRoom214({
      "GET /groups/5": { body: amansGroup },
      "DELETE /groups/5": { status: 204 },
      "GET /groups": { body: [] },
    });

    const button = await screen.findByRole("button", { name: "Delete group" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(await screen.findByText("No groups yet.")).toBeInTheDocument();
    expect(api.lastChange()).toMatchObject({ method: "DELETE", path: "/groups/5" });
  });

  it("keeps Delete greyed out while somebody still owes money, even if I don't", async () => {
    openRoom214({
      "GET /groups/5": { body: { ...amansGroup, members: [aman, riya, karan] } },
      "GET /groups/5/balances": { body: riyaOwes },
    });

    expect(await screen.findByText("owes ₹5.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete group" })).toBeDisabled();
  });

  it("lets me leave when only the others have open debts, and shows why the server refuses", async () => {
    answerConfirm(true);
    const { user } = openRoom214({
      "GET /groups/5": { body: { ...room214, members: [aman, riya, karan] } },
      "GET /groups/5/balances": { body: riyaOwes },
      "DELETE /groups/5/members/me": { status: 409, body: { detail: "Settle up first." } },
    });

    await screen.findByText("owes ₹5.00");
    await user.click(screen.getByRole("button", { name: "Leave group" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Settle up first.");
  });

  it("still shows the names of people who have left", async () => {
    openRoom214({
      "GET /groups/5": { body: { ...room214, former_members: [karan] } },
      "GET /groups/5/balances": { body: allSettled },
      "GET /groups/5/settlements": {
        body: [
          {
            id: 1,
            from_user_id: karan.id,
            to_user_id: aman.id,
            amount_paise: 10000,
            created_by_id: karan.id,
            created_at: "2026-12-20T10:00:00Z",
          },
        ],
      },
    });

    expect(await screen.findByText(/Karan paid you/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Members (2)" })).toBeInTheDocument();
  });
});
