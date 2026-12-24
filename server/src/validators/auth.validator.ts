import { z } from "zod";

// IIT Roorkee email validation
const iitrEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email address")
  .refine(
  (email) =>
    /^[a-zA-Z0-9._%+-]+@(?:[a-zA-Z0-9-]+\.)?iitr\.ac\.in$/.test(email),
  "Only valid IIT Roorkee email addresses are allowed",
);

// Registration request validation
export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must contain at least 2 characters")
    .max(80, "Name cannot exceed 80 characters"),

  email: iitrEmailSchema,

  password: z
    .string()
    .min(12, "Password must contain at least 12 characters")
    .max(128, "Password cannot exceed 128 characters"),
});

// Login request validation
export const loginSchema = z.object({
  email: iitrEmailSchema,

  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Invalid password"),
});

export const verifyEmailSchema = z.object({
  token: z
    .string()
    .length(64, "Invalid verification token"),
});