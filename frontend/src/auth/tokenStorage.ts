/**
 * Keeps the login token in the browser's localStorage, so a page reload doesn't log you out.
 *
 * localStorage can throw (private windows, blocked site data), so every call is wrapped: if it
 * fails, the app still works and you just have to log in again after a reload.
 */

const TOKEN_KEY = "hostelsplit.token";

export function loadToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Not saved: the session lasts until the page is reloaded.
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing was saved, so there is nothing to remove.
  }
}
