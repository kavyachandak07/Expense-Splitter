
import { z } from "zod";

const uuidSchema = z.string().uuid("Invalid ID");

export const createExpenseSchema = z.object({
  description: z
    .string()
    .trim()
    .min(2, "Description must contain at least 2 characters")
    .max(200, "Description cannot exceed 200 characters"),

  totalAmount: z
    .number()
    .int("Amount must be an integer in paise")
    .positive("Amount must be greater than zero"),

  paidById: uuidSchema,

  splitType: z.enum(["EQUAL", "EXACT", "PERCENTAGE"]),

  splits: z
    .array(
      z.object({
        userId: uuidSchema,
        amount: z.number().int().nonnegative().optional(),
        percentageBps: z.number().int().nonnegative().optional(),
      }),
    )
    .min(1, "At least one split is required"),
});
