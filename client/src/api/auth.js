import { api, saveToken } from "./client.js";

export async function isUsernameTaken(username) {
  const { available } = await api(`/auth/check-username?username=${encodeURIComponent(username)}`);
  return !available;
}

export const signUp = (details) => api("/auth/signup", { method: "POST", body: details });

// identifier = email or username
export async function signIn({ identifier, password }) {
  const { access_token, user } = await api("/auth/login", { method: "POST", body: { identifier, password } });
  saveToken(access_token);
  return user;
}

export const whoAmI = () => api("/auth/me");
