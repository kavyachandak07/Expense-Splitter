import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeApi, serverDown } from "../test/fakeApi";
import { apiRequest } from "./client";
import { forgetReplies } from "./wakeServer";

beforeEach(() => {
  vi.useFakeTimers();
  forgetReplies();
});
afterEach(() => vi.useRealTimers());

/** /health fails this many times before it answers. */
function sleepyApi(failures: number) {
  let left = failures;
  return fakeApi({
    "GET /health": () => (left-- > 0 ? { status: 502 } : { body: { status: "ok" } }),
    "GET /groups": { body: [] },
    "POST /groups": { status: 201, body: { id: 1 } },
  });
}

const paths = (api: ReturnType<typeof fakeApi>) => api.calls.map((call) => `${call.method} ${call.path}`);

describe("wakeServer", () => {
  it("waits until the server is awake, then sends the real request once", async () => {
    const api = sleepyApi(2);
    const result = apiRequest("/groups", { method: "POST", json: { name: "Room 214" } });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({ id: 1 });
    expect(paths(api)).toEqual(["GET /health", "GET /health", "GET /health", "POST /groups"]);
  });

  it("asks only once when several requests start together", async () => {
    const api = sleepyApi(0);
    await Promise.all([apiRequest("/groups"), apiRequest("/groups")]);
    expect(paths(api)).toEqual(["GET /health", "GET /groups", "GET /groups"]);
  });

  it("asks again only after a quiet time", async () => {
    const api = sleepyApi(0);
    await apiRequest("/groups");
    await apiRequest("/groups");
    vi.advanceTimersByTime(11 * 60 * 1000);
    await apiRequest("/groups");
    expect(paths(api).filter((path) => path === "GET /health")).toHaveLength(2);
  });

  it("gives up after a while and says that the server can't be reached", async () => {
    serverDown();
    const result = expect(apiRequest("/groups")).rejects.toThrow("Can't reach the server");
    await vi.advanceTimersByTimeAsync(100_000);
    await result;
  });

  it("doesn't wait when this device is offline", async () => {
    serverDown();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(apiRequest("/groups")).rejects.toThrow("Can't reach the server");
    online.mockRestore();
  });
});
