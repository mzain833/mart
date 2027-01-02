import { z } from "zod";

import {
  VENDOR_PAYOUT_ACCOUNT_METHODS,
  VENDOR_PAYOUT_VERIFICATION_STATUSES,
} from "../../models/vendor/Vendor.Model.js";

const ACCOUNT_NUMBER_PATTERN = /^[A-Za-z0-9\s-]{6,34}$/;

const upsertPayoutAccountSchema = z
  .object({
    method: z.enum(VENDOR_PAYOUT_ACCOUNT_METHODS),
    accountTitle: z
      .string()
      .trim()
      .min(2, "Account title must contain at least 2 characters.")
      .max(120, "Account title cannot exceed 120 characters."),
    providerName: z
      .string()
      .trim()
      .min(2, "Bank or wallet name must contain at least 2 characters.")
      .max(120, "Bank or wallet name cannot exceed 120 characters."),
    accountNumber: z
      .string()
      .trim()
      .min(6, "Account number or IBAN must contain at least 6 characters.")
      .max(34, "Account number or IBAN cannot exceed 34 characters.")
      .regex(
        ACCOUNT_NUMBER_PATTERN,
        "Account number or IBAN may only contain letters, numbers, spaces or hyphens."
      ),
  })
  .strict();

const verifyPayoutAccountSchema = z
  .object({
    status: z.enum(VENDOR_PAYOUT_VERIFICATION_STATUSES),
    reason: z
      .string()
      .trim()
      .max(500, "Reason cannot exceed 500 characters.")
      .optional()
      .default(""),
  })
  .strict();

const revealPayoutAccountSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(500, "Reason cannot exceed 500 characters.")
      .optional()
      .default(""),
  })
  .strict();

export {
  revealPayoutAccountSchema,
  upsertPayoutAccountSchema,
  verifyPayoutAccountSchema,
};
