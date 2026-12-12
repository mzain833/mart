
import { Router } from "express";

import orderController from "../../controllers/order/order.controller.js";

import authenticate from "../../middleware/auth/auth.middleware.js";
import optionalAuthenticate from "../../middleware/auth/optional-auth.middleware.js";
import validate from "../../middleware/validate.middleware.js";

import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

import {
  createOrderSchema,
  cancelOrderSchema,
  guestOrderConfirmationSchema,
} from "../../validators/order/order.validator.js";

const router = Router();

const requireIdempotencyKey = (req, res, next) => {
  const idempotencyKey = req.get("Idempotency-Key");

  if (
    typeof idempotencyKey !== "string" ||
    !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)
  ) {
    return next(
      new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "A valid Idempotency-Key header is required."
      )
    );
  }

  return next();
};

router.post(
  "/",
  optionalAuthenticate,
  requireIdempotencyKey,
  validate(createOrderSchema),
  orderController.createOrder
);

router.post(
  "/guest/:orderId/confirmation",
  validate(guestOrderConfirmationSchema),
  orderController.getGuestOrderConfirmation
);

router.get(
  "/my-orders",
  authenticate,
  orderController.getMyOrders
);

router.get(
  "/my-orders/:orderId",
  authenticate,
  orderController.getMyOrderById
);

router.patch(
  "/my-orders/:orderId/cancel",
  authenticate,
  validate(cancelOrderSchema),
  orderController.cancelOrder
);

export default router;
