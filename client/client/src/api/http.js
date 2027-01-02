import { PATHS } from "./contract";

const BASE = `${import.meta.env.VITE_API_URL || ""}/api`;

export async function checkHealth(signal) {
  const res = await fetch(`${BASE}/health`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    cache: "no-store",
  });
  if (!res.ok) return false;
  const data = await res.json();
  return data.status === "ok" && data.database === "connected";
}

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data || null;
    this.code = data?.code;
  }
}

let accessToken = null;
let onSessionLost = () => {};

export const setAccessToken = (token) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;
export const setSessionLostHandler = (fn) => {
  onSessionLost = fn;
};

let refreshing = null;
export function refreshSession() {
  if (!refreshing) {
    refreshing = fetch(`${BASE}${PATHS.refresh}`, { method: "POST", credentials: "include", signal: AbortSignal.timeout(15000) })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (res.status === 401) {
          onSessionLost();
          throw new ApiError(401, "Your session expired. Please log in again.", data);
        }
        if (!res.ok || !data?.accessToken) throw new ApiError(res.status, "Could not refresh your session. Please retry.", data);
        accessToken = data.accessToken;
        return data;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function api(path, { method = "GET", body, auth = true, retry = true } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: "include",
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(auth && accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }

  const data = await res.json().catch(() => null);

  if (res.status === 401 && auth && retry && data?.code === "TOKEN_EXPIRED") {
    try {
      await refreshSession();
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(0, "Cannot reach the server. Please retry.");
    }
    return api(path, { method, body, auth, retry: false });
  }

  if (!res.ok) {
    throw new ApiError(res.status, data?.error || "Something went wrong. Please try again.", data);
  }
  return data;
}
