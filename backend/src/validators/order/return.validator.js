import { z } from "zod";

const reasonSchema = z
  .string()
  .trim()
  .min(5, "Reason must contain at least 5 characters.")
  .max(500, "Reason cannot exceed 500 characters.");

export const createReturnRequestSchema = z
  .object({
    reason: reasonSchema,
  })
  .strict();

export const approveReturnSchema = z
  .object({
    note: z.string().trim().max(500).optional().default(""),
    restock: z.boolean().optional().default(true),
  })
  .strict();

export const rejectReturnSchema = z
  .object({
    reason: reasonSchema,
  })
  .strict();

export const directRefundSchema = z
  .object({
    reason: reasonSchema,
    restock: z.boolean().optional().default(true),
  })
  .strict();
