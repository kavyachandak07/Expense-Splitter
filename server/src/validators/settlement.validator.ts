import { z } from "zod";

export const createSettlementSchema = z.object({
    receivedById: z.string().uuid("Invalid recipient ID"),

    amount: z
        .number()
        .int("Amount must be an integer in paise")
        .positive("Settlement amount must be greater than zero"),

    note: z
        .string()
        .trim()
        .max(200, "Note cannot exceed 200 characters")
        .optional(),
});

export const decideSettlementSchema = z.object({
    decision: z.enum(["CONFIRMED", "REJECTED"]),
});