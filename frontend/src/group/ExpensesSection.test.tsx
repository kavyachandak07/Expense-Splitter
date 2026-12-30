import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Expense } from "../api/types";
import { aman, karan, riya } from "../test/renderApp";
import { openRoom214, room214 } from "../test/room214";

const dinner: Expense = {
  id: 11,
  description: "Canteen dinner",
  amount_paise: 30000,
  paid_by_id: aman.id,
  split_type: "equal",
  splits: [
    { user_id: aman.id, share_paise: 15000, percent_bp: null },
    { user_id: riya.id, share_paise: 15000, percent_bp: null },
  ],
  created_by_id: aman.id,
  created_at: "2026-12-19T14:30:00Z",
  updated_at: "2026-12-19T14:30:00Z",
};

/** Riya paid and Riya added it, so Aman may only look. */
const heater: Expense = {
  ...dinner,
  id: 12,
  description: "Room heater",
  amount_paise: 149900,
  paid_by_id: riya.id,
  created_by_id: riya.id,
  split_type: "percent",
  splits: [
    { user_id: aman.id, share_paise: 37475, percent_bp: 2500 },
    { user_id: riya.id, share_paise: 112425, percent_bp: 7500 },
  ],
};

async function expenseRow(description: string): Promise<HTMLElement> {
  return (await screen.findByText(description)).closest("li")!;
}

describe("the expense list", () => {
  it("shows who paid and what each expense means for me", async () => {
    openRoom214({ "GET /groups/5/expenses": { body: [heater, dinner] } });

    const heaterRow = await expenseRow("Room heater");
    expect(heaterRow).toHaveTextContent("Riya paid ₹1,499.00");
    expect(heaterRow).toHaveTextContent("you borrowed₹374.75");
    const dinnerRow = await expenseRow("Canteen dinner");
    expect(dinnerRow).toHaveTextContent("You paid ₹300.00");
    expect(dinnerRow).toHaveTextContent("you lent₹150.00");
  });

  it("says when an expense has nothing to do with me", async () => {
    const riyasOwn = { ...heater, splits: [{ user_id: riya.id, share_paise: 149900, percent_bp: 10000 }] };
    openRoom214({ "GET /groups/5/expenses": { body: [riyasOwn] } });

    expect(await expenseRow("Room heater")).toHaveTextContent("nothing owed");
  });

  it("lists every share, with percentages when they were used", async () => {
    openRoom214({ "GET /groups/5/expenses": { body: [heater] } });

    await screen.findByText("Room heater");
    const shares = within(screen.getByRole("list", { name: "Shares of Room heater", hidden: true }));
    expect(shares.getByText("You (25%)").closest("li")).toHaveTextContent("₹374.75");
    expect(shares.getByText("Riya (75%)").closest("li")).toHaveTextContent("₹1,124.25");
  });

  it("only offers Edit and Delete on expenses I added or paid for", async () => {
    openRoom214({ "GET /groups/5/expenses": { body: [heater, dinner] } });

    expect(within(await expenseRow("Canteen dinner")).getByText("Edit")).toBeInTheDocument();
    expect(within(await expenseRow("Room heater")).queryByText("Edit")).not.toBeInTheDocument();
  });

  it("shows the newest ten, and older ones when asked", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...dinner, id: 100 - i, description: `Dinner ${12 - i}` }));
    const { user } = openRoom214({ "GET /groups/5/expenses": { body: many } });

    await screen.findByText("Dinner 12");
    expect(screen.getByText("Dinner 3")).toBeInTheDocument();
    expect(screen.queryByText("Dinner 2")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show older (2 more)" }));
    expect(screen.getByText("Dinner 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Show older/ })).not.toBeInTheDocument();
  });

  it("invites me to add the first expense", async () => {
    openRoom214();
    expect(await screen.findByText(/No expenses yet/)).toBeInTheDocument();
  });

  it("shows why the list couldn't be loaded, and doesn't offer the form", async () => {
    openRoom214({ "GET /groups/5/expenses": { status: 500, body: null } });

    expect(await screen.findByRole("alert")).toHaveTextContent("error 500");
    expect(screen.queryByRole("button", { name: "Add expense" })).not.toBeInTheDocument();
  });
});

describe("adding an expense", () => {
  it("splits equally between everyone by default and puts the new expense on top", async () => {
    const { api, user } = openRoom214({
      "GET /groups/5/expenses": { body: [heater] },
      "POST /groups/5/expenses": { status: 201, body: dinner },
    });

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Canteen dinner");
    await user.type(screen.getByLabelText("Amount (₹)"), "300");
    expect(screen.getByText("₹150.00 each")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Canteen dinner");
    expect(api.lastChange()!.body).toEqual({
      description: "Canteen dinner",
      amount_paise: 30000,
      paid_by_id: aman.id,
      split: { type: "equal", user_ids: [riya.id, aman.id] },
    });
    const rows = within(screen.getByRole("list", { name: "Expenses" })).getAllByText(/ paid /);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("You paid ₹300.00"),
      expect.stringContaining("Riya paid ₹1,499.00"),
    ]);
    expect(screen.queryByRole("form", { name: "New expense" })).not.toBeInTheDocument();
  });

  it("adds the expense only once when Save is clicked twice in the same instant", async () => {
    const { api, user } = openRoom214({ "POST /groups/5/expenses": { status: 201, body: dinner } });

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Canteen dinner");
    await user.type(screen.getByLabelText("Amount (₹)"), "300");
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    act(() => {
      save.click(); // user.click would give React time to grey out the button in between
      save.click();
    });

    await screen.findByText("Canteen dinner");
    expect(api.calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("can leave someone out and say that somebody else paid", async () => {
    const { api, user } = openRoom214({
      "GET /groups/5": { body: { ...room214, members: [riya, aman, karan] } },
      "POST /groups/5/expenses": { status: 201, body: dinner },
    });

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Chai");
    await user.type(screen.getByLabelText("Amount (₹)"), "40");
    await user.selectOptions(screen.getByLabelText("Paid by"), "Riya");
    await user.click(screen.getByRole("checkbox", { name: "Karan" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Canteen dinner"); // the server's reply is what gets shown
    expect(api.lastChange()!.body).toMatchObject({
      paid_by_id: riya.id,
      split: { type: "equal", user_ids: [riya.id, aman.id] },
    });
  });

  it("splits by exact amounts, and says what is wrong before asking the server", async () => {
    const { api, user } = openRoom214({ "POST /groups/5/expenses": { status: 201, body: dinner } });

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Amazon order");
    await user.type(screen.getByLabelText("Amount (₹)"), "100.50");
    await user.click(screen.getByRole("radio", { name: "Exact amounts" }));
    await user.type(screen.getByLabelText("Riya"), "60");
    await user.type(screen.getByLabelText("You"), "40");
    expect(screen.getByText("₹0.50 left to share out")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert")).toHaveTextContent("The shares add up to ₹100.00, but the expense is ₹100.50");
    expect(api.calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("You"), ".5");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(); // the message was about the old numbers
    await user.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Canteen dinner");
    expect(api.lastChange()!.body).toMatchObject({
      split: {
        type: "exact",
        shares: [
          { user_id: aman.id, share_paise: 4050 },
          { user_id: riya.id, share_paise: 6000 },
        ],
      },
    });
  });

  it("splits by percentage", async () => {
    const { api, user } = openRoom214({ "POST /groups/5/expenses": { status: 201, body: heater } });

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Room heater");
    await user.type(screen.getByLabelText("Amount (₹)"), "1,499");
    await user.click(screen.getByRole("radio", { name: "Percentages" }));
    await user.type(screen.getByLabelText("You"), "25");
    await user.type(screen.getByLabelText("Riya"), "75");
    expect(screen.getByText("Adds up exactly")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Room heater");
    expect(api.lastChange()!.body).toMatchObject({
      amount_paise: 149900,
      split: {
        type: "percent",
        shares: [
          { user_id: aman.id, percent_bp: 2500 },
          { user_id: riya.id, percent_bp: 7500 },
        ],
      },
    });
  });

  it("keeps what I typed when the server refuses", async () => {
    const { user } = openRoom214({
      "POST /groups/5/expenses": { status: 422, body: { detail: "The person who paid must be in this group" } },
    });

    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.type(screen.getByLabelText("What was it for?"), "Chai");
    await user.type(screen.getByLabelText("Amount (₹)"), "40");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("must be in this group");
    expect(screen.getByLabelText("What was it for?")).toHaveValue("Chai");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("can be cancelled", async () => {
    const { user } = openRoom214();
    await user.click(await screen.findByRole("button", { name: "Add expense" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("What was it for?")).not.toBeInTheDocument();
  });
});

describe("changing an expense", () => {
  it("opens the form filled in and saves the edited expense", async () => {
    const { api, user } = openRoom214({
      "GET /groups/5/expenses": { body: [dinner] },
      "PUT /groups/5/expenses/11": { body: { ...dinner, description: "Canteen lunch" } },
    });

    await user.click(await screen.findByText("Canteen dinner")); // opens the details
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Amount (₹)")).toHaveValue("300");
    await user.clear(screen.getByLabelText("What was it for?"));
    await user.type(screen.getByLabelText("What was it for?"), "Canteen lunch");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Canteen lunch")).toBeInTheDocument();
    expect(screen.queryByText("Canteen dinner")).not.toBeInTheDocument();
    expect(api.lastChange()).toMatchObject({
      method: "PUT",
      body: { description: "Canteen lunch", amount_paise: 30000, split: { user_ids: [aman.id, riya.id] } },
    });
  });

  it("deletes after asking", async () => {
    const { user } = openRoom214({
      "GET /groups/5/expenses": { body: [dinner] },
      "DELETE /groups/5/expenses/11": { status: 204 },
    });
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);

    await user.click(await screen.findByText("Canteen dinner"));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByText("Canteen dinner")).not.toBeInTheDocument());
    expect(confirm).toHaveBeenCalledWith('Delete "Canteen dinner" (₹300.00)?');
  });

  it("does nothing if I change my mind", async () => {
    const { api, user } = openRoom214({ "GET /groups/5/expenses": { body: [dinner] } });
    vi.stubGlobal("confirm", () => false);

    await user.click(await screen.findByText("Canteen dinner"));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(screen.getByText("Canteen dinner")).toBeInTheDocument();
    expect(api.calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("keeps the expense and explains when deleting fails", async () => {
    const { user } = openRoom214({
      "GET /groups/5/expenses": { body: [dinner] },
      "DELETE /groups/5/expenses/11": { status: 404, body: { detail: "Expense not found" } },
    });
    vi.stubGlobal("confirm", () => true);

    await user.click(await screen.findByText("Canteen dinner"));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Expense not found");
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
  });
});
