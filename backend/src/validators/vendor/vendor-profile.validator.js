import { z } from "zod";

const VENDOR_ID_PATTERN = /^[a-f\d]{24}$/i;

export const updateVendorProfileSchema = z
  .object({
    businessName: z
      .string()
      .trim()
      .min(2, "Business name must contain at least 2 characters.")
      .max(160, "Business name cannot exceed 160 characters.")
      .optional(),

    // Accepted for compatibility with clients that echo the session scope.
    // The service always resolves the vendor from req.vendor.
    vendorId: z.string().regex(VENDOR_ID_PATTERN).optional(),
  })
  .strict()
  .refine(
    (data) =>
      Object.keys(data).filter((field) => field !== "vendorId")
        .length > 0,
    {
      message: "At least one editable field is required.",
    }
  );
