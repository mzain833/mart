
import { z } from "zod";

const vendorStatusTransitionSchema = z
  .object({
    status: z.enum([
      "approved",
      "rejected",
      "suspended",
    ]),
    reason: z
      .string()
      .trim()
      .min(5)
      .max(1000),
  })
  .strict();

export default vendorStatusTransitionSchema;
