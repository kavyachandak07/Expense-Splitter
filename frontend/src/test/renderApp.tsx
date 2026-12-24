import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import App from "../App";
import type { User } from "../api/types";
import { AuthProvider } from "../auth/AuthProvider";
import { saveToken } from "../auth/tokenStorage";

export const aman: User = { id: 1, name: "Aman", email: "aman@example.com", upi_id: null };
export const riya: User = { id: 2, name: "Riya", email: "riya@example.com", upi_id: null };
export const karan: User = { id: 3, name: "Karan", email: "karan@example.com", upi_id: null };

/** Renders the whole app at `path`, the way main.tsx does but with a router that needs no browser. */
export function renderApp(path = "/") {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return { user };
}

/** Starts the test already logged in: a saved token that /auth/me (faked by the test) accepts. */
export function startLoggedIn(): void {
  saveToken("test-token");
}
