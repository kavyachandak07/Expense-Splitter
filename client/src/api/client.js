// Every request to the FastAPI backend goes through here.
const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const TOKEN_KEY = "expense-splitter-token";

let onSignedOut = () => {};
export const setSignedOutHandler = (fn) => (onSignedOut = fn);

export const hasToken = () => Boolean(localStorage.getItem(TOKEN_KEY));
export function saveToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// FastAPI sends errors in three shapes; turn each into { message, field }
function readError(detail) {
  if (typeof detail === "string") return { message: detail };
  if (Array.isArray(detail) && detail.length) {
    const { loc = [], msg = "" } = detail[0];
    return { message: msg.replace(/^Value error, /, ""), field: loc.at(-1) };
  }
  return { message: detail?.message || "Something went wrong. Try again.", field: detail?.field };
}

async function request(path, { method = "GET", body } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = body instanceof FormData;
  if (body && !isForm) headers["Content-Type"] = "application/json";

  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body && !isForm ? JSON.stringify(body) : body });
  } catch {
    throw new Error("Can't reach the server. Check that the backend is running.");
  }
  if (!res.ok) {
    if (res.status === 401 && token) onSignedOut();
    const { message, field } = readError((await res.json().catch(() => ({}))).detail);
    throw Object.assign(new Error(message), { field, status: res.status });
  }
  return res;
}

export async function api(path, options) {
  const res = await request(path, options);
  return res.status === 204 ? null : res.json();
}

// Pictures need the login token too, so <img src> alone can't load them.
const pictures = new Map(); // path -> promise of an object URL
export function loadPicture(path) {
  if (!pictures.has(path)) {
    const promise = request(path)
      .then((r) => r.blob())
      .then((b) => URL.createObjectURL(b));
    promise.catch(() => pictures.delete(path));
    pictures.set(path, promise);
  }
  return pictures.get(path);
}
export const forgetPicture = (path) => pictures.delete(path);
export const forgetAllPictures = () => pictures.clear();
