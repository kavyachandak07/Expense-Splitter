/**
 * A pretend backend for tests: replaces fetch, so no server is needed.
 *
 *   const api = fakeApi({ "GET /auth/me": { body: aman } });
 *   ...
 *   expect(api.calls[0]).toMatchObject({ method: "GET", path: "/auth/me" });
 *
 * A route is either a fixed reply or a function that builds one from the request.
 * A request to a route that isn't listed fails the test with a clear message.
 */

import { vi } from "vitest";

export interface FakeReply {
  status?: number; // 200 if left out
  body?: unknown;
}

export interface FakeRequest {
  method: string;
  path: string;
  body: unknown; // parsed JSON, or an object for a form or an upload
  headers: Headers;
}

type Route = FakeReply | ((request: FakeRequest) => FakeReply);

export function fakeApi(routes: Record<string, Route>) {
  const calls: FakeRequest[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const request: FakeRequest = {
      method: init.method ?? "GET",
      path: url.pathname,
      body: parseBody(init.body),
      headers: new Headers(init.headers),
    };
    calls.push(request);

    const route = routes[`${request.method} ${request.path}`];
    if (route === undefined) {
      throw new Error(`fakeApi: no route for ${request.method} ${request.path}`);
    }
    const reply = typeof route === "function" ? route(request) : route;
    const status = reply.status ?? 200;
    const body = status === 204 ? null : JSON.stringify(reply.body ?? null);
    return new Response(body, { status, headers: { "Content-Type": "application/json" } });
  });

  vi.stubGlobal("fetch", fetchMock);
  /** The latest request that changed something. Pages often load data again right after one. */
  const lastChange = () => calls.findLast((call) => call.method !== "GET");
  return { calls, lastChange };
}

function parseBody(body: RequestInit["body"]): unknown {
  if (body instanceof URLSearchParams) return Object.fromEntries(body);
  if (body instanceof FormData) return Object.fromEntries(body);
  if (typeof body === "string") return JSON.parse(body);
  return undefined;
}

/** Makes fetch fail the way it does when the server can't be reached. */
export function serverDown() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }),
  );
}
