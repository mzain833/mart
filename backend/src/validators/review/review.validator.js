import { z } from "zod";

import { REVIEW_STATUSES } from "../../models/review/Review.model.js";

const objectIdSchema = (label) =>
  z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, `Invalid ${label}.`);

const ratingSchema = z
  .number({
    error: "Rating must be a number from 1 to 5.",
  })
  .int("Rating must be a whole number from 1 to 5.")
  .min(1, "Rating must be at least 1.")
  .max(5, "Rating cannot exceed 5.");

const titleSchema = z
  .string()
  .trim()
  .max(100, "Title cannot exceed 100 characters.");

const commentSchema = z
  .string()
  .trim()
  .min(
    10,
    "Review comment must contain at least 10 characters."
  )
  .max(1500, "Review comment cannot exceed 1500 characters.");

export const createReviewSchema = z
  .object({
    orderItemId: objectIdSchema("order item reference"),
    rating: ratingSchema,
    title: titleSchema.optional().default(""),
    comment: commentSchema,
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: ratingSchema.optional(),
    title: titleSchema.optional(),
    comment: commentSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.rating !== undefined ||
      data.title !== undefined ||
      data.comment !== undefined,
    {
      message: "Please provide at least one field to update.",
    }
  );

export const updateReviewStatusSchema = z
  .object({
    status: z.enum(REVIEW_STATUSES, {
      message: "Invalid review status.",
    }),
    reason: z
      .string()
      .trim()
      .max(500, "Reason cannot exceed 500 characters.")
      .optional()
      .default(""),
  })
  .strict();

export const replyReviewSchema = z
  .object({
    message: z
      .string()
      .trim()
      .max(1000, "Reply cannot exceed 1000 characters."),
  })
  .strict();
