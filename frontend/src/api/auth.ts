/** Signup, login, "who am I" and my UPI ID: one function per backend endpoint in routers/auth.py. */

import { apiRequest } from "./client";
import type { Token, User } from "./types";

export function signup(name: string, email: string, password: string): Promise<User> {
  return apiRequest<User>("/auth/signup", {
    method: "POST",
    json: { name, email, password },
    withToken: false,
  });
}

export async function login(email: string, password: string): Promise<string> {
  // OAuth2's login form calls the email "username".
  const token = await apiRequest<Token>("/auth/login", {
    method: "POST",
    form: { username: email, password },
    withToken: false,
  });
  return token.access_token;
}

export function fetchMe(): Promise<User> {
  return apiRequest<User>("/auth/me");
}

/** null removes it. */
export function setMyUpiId(upiId: string | null): Promise<User> {
  return apiRequest<User>("/auth/me/upi-id", { method: "PUT", json: { upi_id: upiId } });
}
