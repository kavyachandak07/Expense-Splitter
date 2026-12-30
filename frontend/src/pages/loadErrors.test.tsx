import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fakeApi } from "../test/fakeApi";
import { aman, renderApp, riya, startLoggedIn } from "../test/renderApp";
import { allSettled, openRoom214, room214 } from "../test/room214";

/** Answers with an error the first time and with `body` after that. */
function failsOnce(body: unknown) {
  let asked = 0;
  return () => (asked++ === 0 ? { status: 500, body: {} } : { body });
}

const payment = {
  id: 1,
  from_user_id: riya.id,
  to_user_id: aman.id,
  amount_paise: 5000,
  created_by_id: riya.id,
  created_at: "2026-12-24T14:30:00Z",
};

describe("Try again after something could not be loaded", () => {
  it.each([
    ["the group", "/groups/5", room214, "Room 214"],
    ["the balances", "/groups/5/balances", allSettled, "You are settled up"],
    ["the expenses", "/groups/5/expenses", [], /No expenses yet/],
    ["the payments", "/groups/5/settlements", [payment], "Payments so far"],
    ["the history", "/groups/5/activity", [], "Nothing has happened here yet."],
  ])("loads %s", async (_name, path, body, shown) => {
    const { user } = openRoom214({ [`GET ${path}`]: failsOnce(body) });

    // Only the broken part shows an error. The others are there as usual.
    expect(await screen.findByRole("alert")).toHaveTextContent("error 500");
    expect(screen.queryByText(shown)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("loads my groups", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": failsOnce([]) });
    const { user } = renderApp("/");
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No groups yet.")).toBeInTheDocument();
  });

  it("isn't offered for a group that doesn't exist", async () => {
    openRoom214({ "GET /groups/5": { status: 404, body: { detail: "Group not found" } } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Group not found");
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

describe("a group with nobody else in it", () => {
  it("points to the form for adding friends", async () => {
    openRoom214({ "GET /groups/5": { body: { ...room214, members: [aman] } } });
    const link = await screen.findByRole("link", { name: "Add your friends" });
    const target = document.querySelector<HTMLElement>(link.getAttribute("href")!)!;
    expect(within(target).getByLabelText("Their email")).toBeInTheDocument();
  });

  it("says nothing about it once there are two", async () => {
    openRoom214();
    await screen.findByRole("heading", { name: "Room 214" });
    expect(screen.queryByText(/only one here/)).not.toBeInTheDocument();
  });
});
