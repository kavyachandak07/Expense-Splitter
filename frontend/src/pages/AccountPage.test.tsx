import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fakeApi, type FakeReply } from "../test/fakeApi";
import { aman, renderApp, startLoggedIn } from "../test/renderApp";

function openAccount(savedUpiId: string | null, reply: FakeReply = {}) {
  startLoggedIn();
  const api = fakeApi({
    "GET /auth/me": { body: { ...aman, upi_id: savedUpiId } },
    "GET /groups": { body: [] },
    "PUT /auth/me/upi-id": reply,
  });
  return { api, ...renderApp("/account") };
}

describe("the account page", () => {
  it("saves my UPI ID, tidied by the server, and remembers it on other pages", async () => {
    const { api, user } = openAccount(null, { body: { ...aman, upi_id: "aman@ybl" } });

    await user.type(await screen.findByLabelText("UPI ID"), " Aman@YBL ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(api.lastChange()!.body).toEqual({ upi_id: "Aman@YBL" });
    expect(screen.getByLabelText("UPI ID")).toHaveValue("aman@ybl");

    await user.click(screen.getByRole("link", { name: "HostelSplit" }));
    await user.click(await screen.findByRole("link", { name: "Aman" }));
    expect(screen.getByLabelText("UPI ID")).toHaveValue("aman@ybl");
  });

  it("removes it when the box is empty", async () => {
    const { api, user } = openAccount("aman@ybl", { body: aman });

    await user.clear(await screen.findByLabelText("UPI ID"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(api.lastChange()!.body).toEqual({ upi_id: null });
  });

  it("explains a refused UPI ID in plain words and keeps what I typed", async () => {
    const problem = { loc: ["body", "upi_id"], msg: "String should match pattern '^[A-Za-z0-9._-]...'" };
    const { user } = openAccount(null, { status: 422, body: { detail: [problem] } });

    await user.type(await screen.findByLabelText("UPI ID"), "aman@iitr.ac.in");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("It should be like name@okaxis");
    expect(screen.getByLabelText("UPI ID")).toHaveValue("aman@iitr.ac.in");
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });
});
