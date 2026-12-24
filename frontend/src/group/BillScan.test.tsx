import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Expense, ScannedBill } from "../api/types";
import type { FakeReply } from "../test/fakeApi";
import { aman, riya } from "../test/renderApp";
import { openRoom214 } from "../test/room214";
import { shrinkPhoto } from "./shrinkPhoto";

// The pretend browser in these tests can't draw pictures, so this one step is replaced.
vi.mock("./shrinkPhoto");
beforeEach(() => {
  vi.mocked(shrinkPhoto).mockImplementation(async (photo) => photo);
});

const scanned: ScannedBill = {
  description: "Ravindra Canteen",
  items: [
    { name: "Thali", price_paise: 20000 },
    { name: "Coffee", price_paise: 10000 },
  ],
  charges_paise: 3000,
  total_paise: 33000,
};

const saved: Expense = {
  id: 21,
  description: "Ravindra Canteen",
  amount_paise: 33000,
  paid_by_id: aman.id,
  split_type: "exact",
  splits: [],
  created_by_id: aman.id,
  created_at: "2026-12-24T14:30:00Z",
  updated_at: "2026-12-24T14:30:00Z",
};

/** Opens the group on a server with bill scan, and chooses a photo. */
async function scanWith(reply: FakeReply) {
  const page = openRoom214({
    "GET /features": { body: { bill_scan: true } },
    "POST /groups/5/bill-scan": reply,
    "POST /groups/5/expenses": { status: 201, body: saved },
  });
  await page.user.click(await screen.findByRole("button", { name: "Scan a bill" }));
  const photo = new File(["photo"], "bill.jpg", { type: "image/jpeg" });
  await page.user.upload(screen.getByLabelText("Photo of the bill"), photo);
  return page;
}

describe("scanning a bill", () => {
  it("isn't offered when the server has no key", async () => {
    openRoom214();
    await screen.findByRole("button", { name: "Add expense" });
    expect(screen.queryByRole("button", { name: "Scan a bill" })).not.toBeInTheDocument();
  });

  it("isn't offered when the server doesn't know the question", async () => {
    openRoom214({ "GET /features": { status: 404, body: { detail: "Not Found" } } });
    await screen.findByRole("button", { name: "Add expense" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says who reads the photo before one is chosen", async () => {
    const { user } = openRoom214({ "GET /features": { body: { bill_scan: true } } });
    await user.click(await screen.findByRole("button", { name: "Scan a bill" }));
    expect(screen.getByText(/sent to Google's Gemini/)).toBeInTheDocument();
  });

  it("splits by item, with tax in proportion, and saves an exact split", async () => {
    const { api, user } = await scanWith({ body: scanned });

    expect(await screen.findByLabelText("Item 1")).toHaveValue("Thali");
    expect(api.lastChange()).toMatchObject({ path: "/groups/5/bill-scan", body: { photo: expect.any(File) } });
    const thali = within(screen.getByRole("group", { name: "Who shared item 1" }));
    await user.click(thali.getByRole("checkbox", { name: "Riya" }));
    const coffee = within(screen.getByRole("group", { name: "Who shared item 2" }));
    await user.click(coffee.getByRole("checkbox", { name: "You" }));

    const shares = within(screen.getByRole("list", { name: "Shares" }));
    expect(shares.getByText("You").closest("li")).toHaveTextContent("₹220.00");
    expect(shares.getByText("Riya").closest("li")).toHaveTextContent("₹110.00");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("form", { name: "Check the bill" })).not.toBeInTheDocument());
    expect(api.lastChange()).toMatchObject({
      path: "/groups/5/expenses",
      body: {
        amount_paise: 33000,
        split: {
          type: "exact",
          shares: [
            { user_id: aman.id, share_paise: 22000 },
            { user_id: riya.id, share_paise: 11000 },
          ],
        },
      },
    });
    expect(within(screen.getByRole("list", { name: "Expenses" })).getByText("Ravindra Canteen")).toBeInTheDocument();
  });

  it("lets me correct what was misread before anything is saved", async () => {
    const misread = { ...scanned, items: [scanned.items[0]!, { name: "Cofee", price_paise: null }] };
    const { api, user } = await scanWith({ body: misread });

    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the price of Cofee");
    await user.type(screen.getByLabelText("Price 2 (₹)"), "90");
    expect(screen.getByText(/adds up to ₹320.00, but the bill says ₹330.00/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Price 2 (₹)"), "{Backspace}{Backspace}100");
    expect(screen.queryByText(/but the bill says/)).not.toBeInTheDocument();
    expect(api.calls.some((call) => call.path === "/groups/5/expenses" && call.method === "POST")).toBe(false);
  });

  it("can add and remove items", async () => {
    const { user } = await scanWith({ body: scanned });
    await user.click(await screen.findByRole("button", { name: "Remove item 1" }));
    expect(screen.getByLabelText("Item 1")).toHaveValue("Coffee");
    await user.click(screen.getByRole("button", { name: "Add an item" }));
    expect(screen.getByLabelText("Item 2")).toHaveValue("");
    expect(screen.getByText("Total: fill in every price")).toBeInTheDocument();
  });

  it("can split only the total, in the normal form", async () => {
    const { user } = await scanWith({ body: scanned });
    await user.click(await screen.findByRole("button", { name: "Split only the total" }));
    expect(screen.getByRole("form", { name: "New expense" })).toBeInTheDocument();
    expect(screen.getByLabelText("What was it for?")).toHaveValue("Ravindra Canteen");
    expect(screen.getByLabelText("Amount (₹)")).toHaveValue("330");
    expect(screen.getByText("₹165.00 each")).toBeInTheDocument();
  });

  it("shows why a scan failed, and lets me try another photo", async () => {
    await scanWith({ status: 422, body: { detail: "No bill was found in this photo" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("No bill was found");
    expect(screen.getByLabelText("Photo of the bill")).toBeInTheDocument();
  });
});
