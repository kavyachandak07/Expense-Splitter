import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeApi, serverDown } from "../test/fakeApi";
import { saveToken } from "../auth/tokenStorage";
import { ApiError, apiRequest, setUnauthorizedHandler } from "./client";

afterEach(() => setUnauthorizedHandler(null));

/** Runs a request that should fail and returns the ApiError it failed with. */
async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe("apiRequest", () => {
  it("sends the saved token, and JSON in and out", async () => {
    saveToken("abc");
    const api = fakeApi({ "POST /groups": { status: 201, body: { id: 7 } } });

    const result = await apiRequest<{ id: number }>("/groups", { method: "POST", json: { name: "Room 214" } });

    expect(result).toEqual({ id: 7 });
    const sent = api.calls[0]!;
    expect(sent.headers.get("Authorization")).toBe("Bearer abc");
    expect(sent.headers.get("Content-Type")).toBe("application/json");
    expect(sent.body).toEqual({ name: "Room 214" });
  });

  it("leaves the token out when asked to", async () => {
    saveToken("old-token");
    const api = fakeApi({ "POST /auth/login": { body: { access_token: "new" } } });

    await apiRequest("/auth/login", { method: "POST", form: { username: "a@b.in", password: "x" }, withToken: false });

    expect(api.calls[0]!.headers.has("Authorization")).toBe(false);
    expect(api.calls[0]!.body).toEqual({ username: "a@b.in", password: "x" });
  });

  it("shows the backend's own message for an error", async () => {
    fakeApi({ "POST /groups/1/members": { status: 404, body: { detail: "No account with this email" } } });

    const error = await failure(apiRequest("/groups/1/members", { method: "POST", json: {} }));

    expect(error.status).toBe(404);
    expect(error.message).toBe("No account with this email");
  });

  it("turns a list of validation problems into one sentence", async () => {
    fakeApi({
      "POST /auth/signup": {
        status: 422,
        body: {
          detail: [
            { loc: ["body", "password"], msg: "String should have at least 8 characters" },
            { loc: ["body", "name"], msg: "Value error, Text must not contain null characters" },
          ],
        },
      },
    });

    const error = await failure(apiRequest("/auth/signup", { method: "POST", json: {} }));

    expect(error.message).toBe(
      "password: String should have at least 8 characters. name: Text must not contain null characters",
    );
  });

  it("has a fallback message when the reply isn't JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Bad gateway</html>", { status: 502 })));

    const error = await failure(apiRequest("/groups"));

    expect(error.message).toBe("Something went wrong (error 502). Please try again.");
  });

  it("explains when the server can't be reached", async () => {
    serverDown();

    const error = await failure(apiRequest("/groups"));

    expect(error.status).toBe(0);
    expect(error.message).toMatch(/can't reach the server/i);
  });

  it("reports a rejected token, but not a failed login", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    fakeApi({ "GET /auth/me": { status: 401, body: { detail: "Could not validate credentials" } } });

    await failure(apiRequest("/auth/me")); // no token saved: just a 401, nothing to log out of
    expect(handler).not.toHaveBeenCalled();

    saveToken("expired");
    await failure(apiRequest("/auth/me"));
    expect(handler).toHaveBeenCalledOnce();
  });

  it("returns nothing for 204 No Content", async () => {
    fakeApi({ "DELETE /groups/1/expenses/3": { status: 204 } });

    await expect(apiRequest("/groups/1/expenses/3", { method: "DELETE" })).resolves.toBeUndefined();
  });
});
