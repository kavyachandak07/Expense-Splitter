import { z } from "zod";

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Group name must be at least 2 characters")
    .max(100, "Group name cannot exceed 100 characters"),

  description: z
    .string()
    .trim()
    .max(500, "Description cannot exceed 500 characters")
    .optional(),
});

export const addGroupMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .toLowerCase()
    .refine(
    (email) => /^[a-zA-Z0-9._%+-]+@(?:[a-zA-Z0-9-]+\.)?iitr\.ac\.in$/.test(email),
    "Only valid IIT Roorkee email addresses are allowed",
    ),
});