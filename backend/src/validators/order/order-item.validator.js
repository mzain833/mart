
import { z } from "zod";

const ORDER_ITEM_TARGET_STATUSES = Object.freeze([
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);

export const updateOrderItemStatusSchema = z
  .object({
    status: z.enum(ORDER_ITEM_TARGET_STATUSES),
    reason: z.string().trim().max(500).optional().default(""),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === "cancelled" && value.reason.length < 5) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message:
          "Cancellation reason must contain 5 to 500 characters.",
      });
    }
  });

export { ORDER_ITEM_TARGET_STATUSES };
