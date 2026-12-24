import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Balances, User } from "../api/types";
import { aman, riya } from "../test/renderApp";
import { allSettled, openRoom214, room214 } from "../test/room214";

const riyaWithUpi: User = { ...riya, upi_id: "riya.k@okaxis" };
const amanWithUpi: User = { ...aman, upi_id: "aman@ybl" };

/** The logged-in user is Aman. */
function oneDebt(from: User, to: User, paise: number): Balances {
  const debt = { from_user_id: from.id, to_user_id: to.id, amount_paise: paise };
  return { ...allSettled, debts: [debt], settle_up: [debt] };
}

function openGroup(members: User[], balances: Balances) {
  return openRoom214({
    "GET /groups/5": { body: { ...room214, members } },
    "GET /groups/5/balances": { body: balances },
  });
}

describe("paying by UPI", () => {
  it("gives the payer a link and a QR code for the exact amount", async () => {
    const { user } = openGroup([riyaWithUpi, aman], oneDebt(aman, riya, 7050));

    await user.click(await screen.findByRole("button", { name: "Pay by UPI" }));

    expect(screen.getByRole("link", { name: "Open UPI app" })).toHaveAttribute(
      "href",
      "upi://pay?pa=riya.k@okaxis&pn=Riya&am=70.50&cu=INR&tn=HostelSplit%20Room%20214",
    );
    expect(screen.getByTitle("UPI QR code: pay Riya ₹70.50")).toBeInTheDocument();
    expect(screen.getByText("riya.k@okaxis")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pay by UPI" })); // the same button closes it
    expect(screen.queryByRole("link", { name: "Open UPI app" })).not.toBeInTheDocument();
  });

  it("gives the receiver a code to show, but no link to pay themselves", async () => {
    const { user } = openGroup([riya, amanWithUpi], oneDebt(riya, aman, 7000));

    await user.click(await screen.findByRole("button", { name: "Show UPI code" }));

    expect(screen.getByTitle("UPI QR code: pay Aman ₹70.00")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open UPI app" })).not.toBeInTheDocument();
  });

  it("says so when the receiver has no UPI ID", async () => {
    const { user } = openGroup([riya, aman], oneDebt(aman, riya, 7000));

    await user.click(await screen.findByRole("button", { name: "Pay by UPI" }));

    expect(screen.getByText(/Riya hasn't added a UPI ID yet/)).toBeInTheDocument();
  });

  it("sends me to my account when it is my UPI ID that is missing", async () => {
    const { user } = openGroup([riya, aman], oneDebt(riya, aman, 7000));

    await user.click(await screen.findByRole("button", { name: "Show UPI code" }));
    await user.click(screen.getByRole("link", { name: "Add your UPI ID" }));

    expect(screen.getByRole("heading", { name: "Your account" })).toBeInTheDocument();
  });

  it("hides the code once the payment is recorded, so it can't be paid twice", async () => {
    let paid = false;
    const { user } = openRoom214({
      "GET /groups/5": { body: { ...room214, members: [riyaWithUpi, aman] } },
      "GET /groups/5/balances": () => ({ body: paid ? allSettled : oneDebt(aman, riya, 7000) }),
      "POST /groups/5/settlements": () => {
        paid = true;
        const payment = { id: 1, from_user_id: 1, to_user_id: 2, amount_paise: 7000, created_by_id: 1 };
        return { status: 201, body: { ...payment, created_at: "2026-12-23T09:00:00Z" } };
      },
    });

    const plan = await screen.findByRole("list", { name: "Settle-Up plan" });
    await user.click(within(plan).getByRole("button", { name: "Pay by UPI" }));
    await user.click(within(plan).getByRole("button", { name: "Record payment" }));
    expect(screen.queryByRole("link", { name: "Open UPI app" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    await waitFor(() => expect(plan).not.toBeInTheDocument());
    expect(screen.queryByTitle(/UPI QR code/)).not.toBeInTheDocument();
  });
});
