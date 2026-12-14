import { z } from "zod";

import { VENDOR_PAYOUT_METHODS } from "../../models/vendor/VendorPayout.model.js";

const recordVendorPayoutSchema = z
  .object({
    amount: z
      .number()
      .finite("Payout amount must be a finite number.")
      .positive("Payout amount must be greater than zero."),
    method: z.enum(VENDOR_PAYOUT_METHODS),
    externalReference: z
      .string()
      .trim()
      .min(3, "Payout reference must contain at least 3 characters.")
      .max(120, "Payout reference cannot exceed 120 characters."),
    note: z
      .string()
      .trim()
      .max(500, "Payout note cannot exceed 500 characters.")
      .optional()
      .default(""),
  })
  .strict();

export { VENDOR_PAYOUT_METHODS };
export default recordVendorPayoutSchema;
