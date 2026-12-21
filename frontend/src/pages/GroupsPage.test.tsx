import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fakeApi } from "../test/fakeApi";
import { aman, renderApp, startLoggedIn } from "../test/renderApp";

const room214 = { id: 5, name: "Room 214", created_by_id: 1, members: [aman] };

describe("the groups page", () => {
  it("lists my groups with how many people are in each", async () => {
    startLoggedIn();
    fakeApi({
      "GET /auth/me": { body: aman },
      "GET /groups": {
        body: [
          { id: 2, name: "Goa trip", member_count: 4 },
          { id: 1, name: "Room 214", member_count: 1 },
        ],
      },
    });
    renderApp("/");

    const list = await screen.findByRole("list");
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Goa trip4 members", "Room 2141 member"]);
    expect(links[0]).toHaveAttribute("href", "/groups/2");
  });

  it("explains what to do when there are no groups yet", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": { body: [] } });
    renderApp("/");

    expect(await screen.findByText("No groups yet.")).toBeInTheDocument();
  });

  it("shows an error if the groups can't be loaded", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": { status: 500, body: {} } });
    renderApp("/");

    expect(await screen.findByRole("alert")).toHaveTextContent("error 500");
  });

  it("creates a group and opens it", async () => {
    startLoggedIn();
    const api = fakeApi({
      "GET /auth/me": { body: aman },
      "GET /groups": { body: [] },
      "POST /groups": { status: 201, body: room214 },
      "GET /groups/5": { body: room214 },
    });
    const { user } = renderApp("/");

    const create = await screen.findByRole("button", { name: "Create group" });
    expect(create).toBeDisabled(); // nothing typed yet
    await user.type(screen.getByLabelText("Group name"), "Room 214");
    await user.click(create);

    expect(await screen.findByRole("heading", { name: "Room 214" })).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "POST")!.body).toEqual({ name: "Room 214" });
  });

  it("keeps the name and shows why when creating fails", async () => {
    startLoggedIn();
    fakeApi({
      "GET /auth/me": { body: aman },
      "GET /groups": { body: [] },
      "POST /groups": { status: 503, body: { detail: "Database is busy, try again" } },
    });
    const { user } = renderApp("/");

    await user.type(await screen.findByLabelText("Group name"), "Room 214");
    await user.click(screen.getByRole("button", { name: "Create group" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Database is busy, try again");
    expect(screen.getByLabelText("Group name")).toHaveValue("Room 214"); // nothing to type again
    expect(screen.getByRole("button", { name: "Create group" })).toBeEnabled();
  });

  it("can't create a group whose name is only spaces", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": { body: [] } });
    const { user } = renderApp("/");

    await user.type(await screen.findByLabelText("Group name"), "   ");

    expect(screen.getByRole("button", { name: "Create group" })).toBeDisabled();
  });
});
