const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

const TOKEN_STORAGE_KEY = "iitr_splitwise_token";

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function extractErrorMessage(data, fallbackStatus) {
  if (data && typeof data.detail === "string") {
    return data.detail;
  }
  if (data && Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail
      .map((item) => item?.msg || "Invalid input")
      .join(", ");
  }
  return `Request failed with status ${fallbackStatus}`;
}

function handleUnauthorizedIfNeeded(response, path) {
  if (response.status === 401 && path !== "/auth/login") {
    // Clear expired or tampered tokens globally and send the user back to /login.
    clearStoredToken();
    window.dispatchEvent(new Event("auth:unauthorized"));
    if (
      window.location.pathname !== "/login" &&
      window.location.pathname !== "/signup"
    ) {
      window.location.assign("/login");
    }
  }
}

async function parseErrorResponse(response) {
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  const error = new Error(extractErrorMessage(data, response.status));
  error.status = response.status;
  return error;
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  handleUnauthorizedIfNeeded(response, path);

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function apiDownload(path) {
  const token = getStoredToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, { headers });
  handleUnauthorizedIfNeeded(response, path);

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match ? match[1] : "expenses.csv";
  const blob = await response.blob();
  return { blob, filename };
}
