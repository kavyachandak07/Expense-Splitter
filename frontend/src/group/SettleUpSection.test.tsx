import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Balances, Expense, Settlement } from "../api/types";
import type { FakeReply } from "../test/fakeApi";
import { aman, karan, riya } from "../test/renderApp";
import { allSettled, openRoom214, room214 } from "../test/room214";

const threeMembers = { ...room214, members: [riya, aman, karan] };

/** Karan owes Riya ₹50 and Riya owes Aman ₹120, so Karan can pay Aman directly. */
const someDebts: Balances = {
  members: [
    { user_id: riya.id, net_paise: -7000 },
    { user_id: aman.id, net_paise: 12000 },
    { user_id: karan.id, net_paise: -5000 },
  ],
  debts: [
    { from_user_id: riya.id, to_user_id: aman.id, amount_paise: 12000 },
    { from_user_id: karan.id, to_user_id: riya.id, amount_paise: 5000 },
  ],
  settle_up: [
    { from_user_id: riya.id, to_user_id: aman.id, amount_paise: 7000 },
    { from_user_id: karan.id, to_user_id: aman.id, amount_paise: 5000 },
  ],
};

const riyaPaidMe: Settlement = {
  id: 31,
  from_user_id: riya.id,
  to_user_id: aman.id,
  amount_paise: 7000,
  created_by_id: aman.id,
  created_at: "2026-12-20T09:00:00Z",
};

const chai: Expense = {
  id: 12,
  description: "Chai",
  amount_paise: 4000,
  paid_by_id: aman.id,
  split_type: "equal",
  splits: [{ user_id: riya.id, share_paise: 4000, percent_bp: null }],
  created_by_id: aman.id,
  created_at: "2026-12-20T09:00:00Z",
  updated_at: "2026-12-20T09:00:00Z",
};

/** A backend whose balances change once a payment was recorded or undone, like the real one. */
function balancesThatChange(before: Balances, after: Balances) {
  let changed = false;
  return {
    "GET /groups/5/balances": () => ({ body: changed ? after : before }),
    "POST /groups/5/settlements": () => {
      changed = true;
      return { status: 201, body: riyaPaidMe };
    },
    "DELETE /groups/5/settlements/31": () => {
      changed = true;
      return { status: 204 };
    },
  };
}

function planList() {
  return screen.findByRole("list", { name: "Settle-Up plan" });
}

describe("balances", () => {
  it("shows where I stand, where everyone else stands, and why", async () => {
    openRoom214({ "GET /groups/5": { body: threeMembers }, "GET /groups/5/balances": { body: someDebts } });

    expect(await screen.findByText("You get back ₹120.00")).toBeInTheDocument();
    const others = within(screen.getByRole("list", { name: "Balances" })).getAllByRole("listitem");
    expect(others.map((row) => row.textContent)).toEqual(["Riyaowes ₹70.00", "Karanowes ₹50.00"]);
    const debts = within(screen.getByRole("list", { name: "Who owes whom", hidden: true }));
    expect(debts.getByText("Riya owes you ₹120.00")).toBeInTheDocument();
    expect(debts.getByText("Karan owes Riya ₹50.00")).toBeInTheDocument();
  });

  it("says so when I owe money, and when everyone is even", async () => {
    const iOwe: Balances = {
      members: [
        { user_id: riya.id, net_paise: 5000 },
        { user_id: aman.id, net_paise: -5000 },
      ],
      debts: [{ from_user_id: aman.id, to_user_id: riya.id, amount_paise: 5000 }],
      settle_up: [{ from_user_id: aman.id, to_user_id: riya.id, amount_paise: 5000 }],
    };
    const { user } = openRoom214(balancesThatChange(iOwe, allSettled));

    expect(await screen.findByText("You owe ₹50.00")).toBeInTheDocument();
    expect(await planList()).toHaveTextContent("You pay Riya ₹50.00");
    await user.click(screen.getByRole("button", { name: "Record payment" }));
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    expect(await screen.findByText("You are settled up")).toBeInTheDocument();
    expect(screen.getByText("Everyone is settled up. Nothing to pay.")).toBeInTheDocument();
  });

  it("shows one error when the balances can't be loaded, and no plan", async () => {
    openRoom214({ "GET /groups/5/balances": { status: 500, body: null } });

    expect(await screen.findByRole("alert")).toHaveTextContent("error 500");
    expect(screen.queryByText(/Everyone is settled up/)).not.toBeInTheDocument();
  });

  it("are loaded again after a new expense, but not after a refused one", async () => {
    let reply: FakeReply = { status: 422, body: { detail: "Refused" } };
    const { api, user } = openRoom214({ "POST /groups/5/expenses": () => reply });
    const balanceRequests = () => api.calls.filter((call) => call.path.endsWith("/balances")).length;

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Chai");
    await user.type(screen.getByLabelText("Amount (₹)"), "40");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    expect(balanceRequests()).toBe(1);

    reply = { status: 201, body: chai };
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(balanceRequests()).toBe(2));
  });
});

describe("the Settle-Up plan", () => {
  it("lists the payments, and lets me record only my own", async () => {
    openRoom214({
      "GET /groups/5": { body: threeMembers },
      "GET /groups/5/balances": {
        body: { ...someDebts, settle_up: [...someDebts.settle_up, { from_user_id: 3, to_user_id: 2, amount_paise: 100 }] },
      },
    });

    const rows = within(await planList()).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("p")!.textContent)).toEqual([
      "Riya pays you ₹70.00",
      "Karan pays you ₹50.00",
      "Karan pays Riya ₹1.00",
    ]);
    expect(screen.getByText("These 3 payments clear every debt in the group.")).toBeInTheDocument();
    expect(within(rows[0]!).getByRole("button", { name: "Record payment" })).toBeInTheDocument();
    expect(within(rows[2]!).queryByRole("button")).not.toBeInTheDocument();
  });

  it("records a payment, adds it to the list and shows the new plan", async () => {
    const after = { ...someDebts, settle_up: [someDebts.settle_up[1]!] };
    const { api, user } = openRoom214({
      "GET /groups/5": { body: threeMembers },
      ...balancesThatChange(someDebts, after),
    });

    await user.click(within(await planList()).getAllByRole("button", { name: "Record payment" })[0]!);
    expect(screen.getByLabelText("Amount paid (₹)")).toHaveValue("70");
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    const payments = await screen.findByRole("list", { name: "Payments so far" });
    expect(payments).toHaveTextContent("Riya paid you ₹70.00");
    expect(api.lastChange()!.body).toEqual({ from_user_id: riya.id, to_user_id: aman.id, amount_paise: 7000 });
    expect(await screen.findByText("This payment clears every debt in the group.")).toBeInTheDocument();
    expect(await planList()).not.toHaveTextContent("Riya");
  });

  it("can record a part of the amount", async () => {
    const { api, user } = openRoom214({
      "GET /groups/5": { body: threeMembers },
      ...balancesThatChange(someDebts, someDebts),
    });

    await user.click(within(await planList()).getAllByRole("button", { name: "Record payment" })[0]!);
    await user.clear(screen.getByLabelText("Amount paid (₹)"));
    await user.type(screen.getByLabelText("Amount paid (₹)"), "30");
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    await screen.findByRole("list", { name: "Payments so far" });
    expect(api.lastChange()!.body).toMatchObject({ amount_paise: 3000 });
  });

  it("keeps the form open and explains when the server refuses", async () => {
    const { user } = openRoom214({
      "GET /groups/5": { body: threeMembers },
      "GET /groups/5/balances": { body: someDebts },
      "POST /groups/5/settlements": { status: 422, body: { detail: "Both people must be in this group" } },
    });

    await user.click(within(await planList()).getAllByRole("button", { name: "Record payment" })[0]!);
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Both people must be in this group");
    expect(screen.getByRole("button", { name: "Save payment" })).toBeEnabled();
  });
});

describe("other payments", () => {
  it("can be recorded without a plan, after choosing the other person", async () => {
    const { api, user } = openRoom214(balancesThatChange(allSettled, someDebts));

    await user.click(await screen.findByRole("button", { name: "Record another payment" }));
    await user.type(screen.getByLabelText("Amount paid (₹)"), "70");
    await user.click(screen.getByRole("button", { name: "Save payment" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose who paid and who was paid");

    await user.selectOptions(screen.getByLabelText("Who was paid"), "Riya");
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    await screen.findByRole("list", { name: "Payments so far" });
    expect(api.lastChange()!.body).toEqual({ from_user_id: aman.id, to_user_id: riya.id, amount_paise: 7000 });
  });

  it("can be undone, which brings the debt back", async () => {
    const { user } = openRoom214({
      "GET /groups/5/settlements": { body: [riyaPaidMe] },
      ...balancesThatChange(allSettled, someDebts),
    });
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);

    await user.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(screen.queryByText("Payments so far")).not.toBeInTheDocument());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Undo "Riya paid you ₹70.00"?'));
    expect(await planList()).toHaveTextContent("Riya pays you ₹70.00");
  });

  it("can only be undone by the two people involved", async () => {
    const notMine = { ...riyaPaidMe, to_user_id: karan.id };
    openRoom214({ "GET /groups/5": { body: threeMembers }, "GET /groups/5/settlements": { body: [notMine] } });

    expect(await screen.findByRole("list", { name: "Payments so far" })).toHaveTextContent("Riya paid Karan");
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("aren't offered while I am alone in the group", async () => {
    openRoom214({ "GET /groups/5": { body: { ...room214, members: [aman] } } });

    await screen.findByText(/Everyone is settled up/);
    expect(screen.queryByRole("button", { name: "Record another payment" })).not.toBeInTheDocument();
  });
});
