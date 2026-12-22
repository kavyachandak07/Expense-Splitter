import argon2 from "argon2";

// Hash a password before storing it in the database.
export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
  });
}

// Verify a submitted password against its stored hash.
export async function verifyPassword(
  password: string,
  hashedPassword: string,
): Promise<boolean> {
  return argon2.verify(hashedPassword, password);
}