import { randomBytes, createHash } from "node:crypto";

// Generate a cryptographically secure random token.
export function generateVerificationToken(): string {
  return randomBytes(32).toString("hex");
}

// Hash the token before storing it in the database.
export function hashVerificationToken(token: string): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}