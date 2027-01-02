
import { z } from "zod";

const updateVendorCommissionSchema = z
  .object({
    commissionRate: z.number().finite().min(0).max(1).nullable(),
    reason: z
      .string()
      .trim()
      .min(5)
      .max(1000)
      .optional()
      .default(""),
  })
  .strict();

export default updateVendorCommissionSchema;
