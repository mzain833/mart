import { z } from "zod";

import { productBaseSchema } from "../product/product.validator.js";

const VENDOR_ID_PATTERN = /^[a-f\d]{24}$/i;

const vendorProductSchema = productBaseSchema
  .omit({ slug: true })
  .extend({
    // Accepted for FR-2 compatibility. The service always uses the vendor
    // resolved from the authenticated session.
    vendorId: z.string().regex(VENDOR_ID_PATTERN).optional(),
  })
  .strict();

const requireCategory = (data) =>
  Boolean(data.categoryId || data.category);

const compareAtPriceMustBeHigher = (data) =>
  data.compareAtPrice == null || data.compareAtPrice > data.price;

const hasNonScopeField = (data) =>
  Object.keys(data).filter((field) => field !== "vendorId").length >
  0;

export const createVendorProductSchema = vendorProductSchema
  .omit({ isActive: true })
  .refine(requireCategory, {
    message: "Please select a product category.",
    path: ["categoryId"],
  })
  .refine(compareAtPriceMustBeHigher, {
    message: "Compare-at price must be greater than the selling price.",
    path: ["compareAtPrice"],
  });

export const updateVendorProductSchema = vendorProductSchema
  .omit({ sku: true })
  .partial()
  .refine(hasNonScopeField, {
    message: "At least one editable field is required.",
  })
  .refine(
    (data) =>
      data.images === undefined || data.images.length > 0,
    {
      message: "A product must keep at least one image.",
      path: ["images"],
    }
  )
  .refine(
    (data) =>
      data.compareAtPrice === undefined ||
      data.compareAtPrice === null ||
      data.price === undefined ||
      data.compareAtPrice > data.price,
    {
      message: "Compare-at price must be greater than the selling price.",
      path: ["compareAtPrice"],
    }
  );
