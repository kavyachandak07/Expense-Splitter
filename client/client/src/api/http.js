import { PATHS } from "./contract";

const BASE = `${import.meta.env.VITE_API_URL || ""}/api`;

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
    refreshing = fetch(`${BASE}${PATHS.refresh}`, { method: "POST", credentials: "include" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.accessToken) throw new ApiError(res.status, data?.error || "Session expired", data);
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
    } catch {
      onSessionLost();
      throw new ApiError(401, "Your session expired. Please log in again.");
    }
    return api(path, { method, body, auth, retry: false });
  }

  if (!res.ok) {
    throw new ApiError(res.status, data?.error || "Something went wrong. Please try again.", data);
  }
  return data;
}
