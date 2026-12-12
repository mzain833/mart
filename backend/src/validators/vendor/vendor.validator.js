import { z } from "zod";

export const createVendorApplicationSchema = z
  .object({
    businessName: z
      .string()
      .trim()
      .min(2, "Business name must contain at least 2 characters.")
      .max(160, "Business name cannot exceed 160 characters."),
  })
  .strict();