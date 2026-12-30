/**
 * Keeps the login token in the browser's localStorage, so a page reload doesn't log you out.
 *
 * localStorage can throw (private windows, blocked site data), so every call is wrapped. If it
 * fails, the token is kept in a variable instead: the app still works, and you just have to log in
 * again after a reload.
 */

const TOKEN_KEY = "hostelsplit.token";

let unsavedToken: string | null = null; // only used if localStorage doesn't take the token

export function loadToken(): string | null {
  if (unsavedToken !== null) return unsavedToken;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    unsavedToken = null;
  } catch {
    unsavedToken = token; // the session lasts until the page is reloaded
  }
}

export function clearToken(): void {
  unsavedToken = null;
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing was saved, so there is nothing to remove.
  }
}

/**
 * Calls `listener` when another tab of this browser logs in or out. All tabs share localStorage, so
 * from then on this tab sends the other token too. Returns a function that stops listening.
 */
export function onTokenChangedElsewhere(listener: () => void): () => void {
  function handleStorage(event: StorageEvent) {
    // The browser only sends this event to the other tabs. key is null if everything was cleared.
    if (event.key === TOKEN_KEY || event.key === null) listener();
  }
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}
