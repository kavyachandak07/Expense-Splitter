import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fakeApi } from "../test/fakeApi";
import { aman, karan, renderApp, riya, startLoggedIn } from "../test/renderApp";

const room214 = { id: 5, name: "Room 214", created_by_id: 2, members: [riya, aman] };

/** Logged in as Aman, looking at Room 214, with any extra routes the test needs. */
function openRoom214(extraRoutes = {}) {
  startLoggedIn();
  const api = fakeApi({ "GET /auth/me": { body: aman }, "GET /groups/5": { body: room214 }, ...extraRoutes });
  const { user } = renderApp("/groups/5");
  return { api, user };
}

async function memberNames(): Promise<string[]> {
  const heading = await screen.findByRole("heading", { name: /Members/ });
  const list = within(heading.parentElement!).getByRole("list");
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("p")!.textContent!);
}

describe("the group page", () => {
  it("shows the members, marks me and who created the group", async () => {
    openRoom214();

    expect(await screen.findByRole("heading", { name: "Room 214" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Members (2)" })).toBeInTheDocument();
    expect(await memberNames()).toEqual(["Riya", "Aman(you)"]);
    const riyaRow = screen.getByText("riya@example.com").closest("li")!;
    expect(within(riyaRow).getByText("created the group")).toBeInTheDocument();
  });

  it("adds a member by email and clears the box for the next one", async () => {
    const withKaran = { ...room214, members: [riya, aman, karan] };
    const { api, user } = openRoom214({ "POST /groups/5/members": { status: 201, body: withKaran } });

    await user.type(await screen.findByLabelText("Their email"), "  Karan@Example.com ");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Karan was added to the group.");
    expect(await memberNames()).toEqual(["Riya", "Aman(you)", "Karan"]);
    expect(screen.getByLabelText("Their email")).toHaveValue("");
    // An email input drops the spaces by itself; the server makes it lower case.
    expect(api.calls.at(-1)!.body).toEqual({ email: "Karan@Example.com" });
  });

  it("explains when there is no account with that email", async () => {
    const { user } = openRoom214({
      "POST /groups/5/members": {
        status: 404,
        body: { detail: "No account with this email. Ask them to sign up first" },
      },
    });

    await user.type(await screen.findByLabelText("Their email"), "stranger@example.com");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Ask them to sign up first");
    expect(screen.getByLabelText("Their email")).toHaveValue("stranger@example.com"); // fix a typo, retry
    expect(await memberNames()).toEqual(["Riya", "Aman(you)"]);
  });

  it("explains when the person is already in the group", async () => {
    const { user } = openRoom214({
      "POST /groups/5/members": { status: 409, body: { detail: "This person is already in the group" } },
    });

    await user.type(await screen.findByLabelText("Their email"), "riya@example.com");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("already in the group");
  });

  it("says 'Group not found' for a group I'm not in", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups/9": { status: 404, body: { detail: "Group not found" } } });
    renderApp("/groups/9");

    expect(await screen.findByRole("alert")).toHaveTextContent("Group not found");
    expect(screen.getByRole("link", { name: "← All groups" })).toHaveAttribute("href", "/");
  });

  it("doesn't ask the server about an address that isn't a group id", async () => {
    startLoggedIn();
    const api = fakeApi({ "GET /auth/me": { body: aman } });
    renderApp("/groups/abc");

    expect(await screen.findByRole("alert")).toHaveTextContent("Group not found");
    expect(api.calls.map((call) => call.path)).toEqual(["/auth/me"]);
  });

  it("comes back to the group after logging in", async () => {
    fakeApi({
      "POST /auth/login": { body: { access_token: "fresh-token", token_type: "bearer" } },
      "GET /auth/me": { body: aman },
      "GET /groups/5": { body: room214 },
    });
    const { user } = renderApp("/groups/5"); // a link a friend sent, opened while logged out

    await user.type(await screen.findByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "hostel-demo");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "Room 214" })).toBeInTheDocument();
  });
});
