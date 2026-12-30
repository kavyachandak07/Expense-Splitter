import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeApi, serverDown } from "../test/fakeApi";
import { aman, renderApp, riya, startLoggedIn } from "../test/renderApp";
import { clearToken, loadToken, saveToken } from "./tokenStorage";

const loginWorks = {
  "POST /auth/login": { body: { access_token: "fresh-token", token_type: "bearer" } },
  "GET /auth/me": { body: aman },
  "GET /groups": { body: [] },
};

describe("logging in and out", () => {
  it("sends someone who isn't logged in to the login page", async () => {
    fakeApi({});
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
  });

  it("logs in, saves the token and shows the home page", async () => {
    const api = fakeApi(loginWorks);
    const { user } = renderApp("/login");

    await user.type(screen.getByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "hostel-demo");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Aman")).toBeInTheDocument(); // in the header
    expect(loadToken()).toBe("fresh-token");
    expect(api.calls[0]!.body).toEqual({ username: "aman@example.com", password: "hostel-demo" });
    expect(api.calls[1]!.headers.get("Authorization")).toBe("Bearer fresh-token");
  });

  it("shows the server's message when the password is wrong", async () => {
    fakeApi({ "POST /auth/login": { status: 401, body: { detail: "Incorrect email or password" } } });
    const { user } = renderApp("/login");

    await user.type(screen.getByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
    expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled(); // can try again
    expect(loadToken()).toBeNull();
  });

  it("logs out: forgets the token and returns to the login page", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": { body: [] } });
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
    expect(loadToken()).toBeNull();
  });
});

describe("signing up", () => {
  it("creates the account and logs straight in", async () => {
    const api = fakeApi({ ...loginWorks, "POST /auth/signup": { status: 201, body: aman } });
    const { user } = renderApp("/signup");

    await user.type(screen.getByLabelText("Name"), "Aman");
    await user.type(screen.getByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "hostel-demo");
    await user.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
    expect(api.calls.map((call) => `${call.method} ${call.path}`).slice(0, 3)).toEqual([
      "POST /auth/signup",
      "POST /auth/login",
      "GET /auth/me",
    ]);
    expect(api.calls[0]!.body).toEqual({ name: "Aman", email: "aman@example.com", password: "hostel-demo" });
  });

  it("refuses a short password without asking the server", async () => {
    const api = fakeApi({});
    const { user } = renderApp("/signup");

    await user.type(screen.getByLabelText("Name"), "Aman");
    await user.type(screen.getByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("at least 8 characters");
    expect(api.calls).toHaveLength(0);
  });

  it("says so when the email is already taken", async () => {
    fakeApi({ "POST /auth/signup": { status: 409, body: { detail: "An account with this email already exists" } } });
    const { user } = renderApp("/signup");

    await user.type(screen.getByLabelText("Name"), "Aman");
    await user.type(screen.getByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "hostel-demo");
    await user.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
  });
});

describe("coming back with a saved token", () => {
  it("stays logged in after a page reload", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": { body: [] } });
    renderApp("/");

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("logs out when the saved token has expired", async () => {
    startLoggedIn();
    fakeApi({ "GET /auth/me": { status: 401, body: { detail: "Could not validate credentials" } } });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
    expect(loadToken()).toBeNull();
  });

  it("keeps the token and offers a retry when the server is down", async () => {
    startLoggedIn();
    serverDown();
    const { user } = renderApp("/");

    expect(await screen.findByText("Can't reach the server right now.")).toBeInTheDocument();
    expect(loadToken()).toBe("test-token");

    fakeApi({ "GET /auth/me": { body: aman }, "GET /groups": { body: [] } });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
  });
});

describe("when the browser blocks localStorage", () => {
  afterEach(() => {
    clearToken();
    vi.restoreAllMocks();
  });

  it("still logs in and out, with the token kept in memory", async () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
    const api = fakeApi(loginWorks);
    const { user } = renderApp("/login");

    await user.type(screen.getByLabelText("Email"), "aman@example.com");
    await user.type(screen.getByLabelText("Password"), "hostel-demo");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    await user.click(await screen.findByRole("button", { name: "Log out" }));
    const me = api.calls.find((call) => call.path === "/auth/me")!;
    expect(me.headers.get("Authorization")).toBe("Bearer fresh-token");
    expect(loadToken()).toBeNull();
  });
});

describe("two tabs of the same browser", () => {
  /** What this tab notices when another one changes the token: localStorage and an event. */
  function inAnotherTab(change: () => void) {
    act(() => {
      change();
      window.dispatchEvent(new StorageEvent("storage", { key: "hostelsplit.token" }));
    });
  }

  /** Answers /auth/me by the token, like the real server. */
  const twoPeople = {
    "GET /auth/me": ({ headers }: { headers: Headers }) => ({
      body: headers.get("Authorization") === "Bearer riyas-token" ? riya : aman,
    }),
    "GET /groups": { body: [] },
  };

  it("logs out here when the other tab logs out", async () => {
    startLoggedIn();
    fakeApi(twoPeople);
    renderApp("/");
    await screen.findByRole("link", { name: "Aman" });

    inAnotherTab(clearToken);
    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
  });

  it("shows the new person when somebody else logs in there", async () => {
    startLoggedIn();
    fakeApi(twoPeople);
    renderApp("/");
    await screen.findByRole("link", { name: "Aman" });

    inAnotherTab(() => saveToken("riyas-token"));
    expect(await screen.findByRole("link", { name: "Riya" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Aman" })).not.toBeInTheDocument();
  });
});
