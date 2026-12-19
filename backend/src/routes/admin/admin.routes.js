
import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import authorizeAdmin from "../../middleware/admin.middleware.js";
import validate from "../../middleware/validate.middleware.js";

import adminController from "../../controllers/admin/admin.controller.js";
import adminOrderController from "../../controllers/admin/admin-order.controller.js";
import adminReturnController from "../../controllers/admin/admin-return.controller.js";
import adminReviewController from "../../controllers/admin/admin-review.controller.js";
import adminCustomerController from "../../controllers/admin/admin-customer.controller.js";
import adminVendorsController from "../../controllers/admin/admin-vendors.controller.js";
import {
  updateProductApprovalSchema,
} from "../../validators/product/product.validator.js";
import {
  updateAdminOrderStatusSchema,
  cancelAdminOrderSchema,
} from "../../validators/order/admin-order.validator.js";
import { updateOrderItemStatusSchema } from "../../validators/order/order-item.validator.js";
import {
  approveReturnSchema,
  directRefundSchema,
  rejectReturnSchema,
} from "../../validators/order/return.validator.js";
import {
  replyReviewSchema,
  updateReviewStatusSchema,
} from "../../validators/review/review.validator.js";

const router = Router();

router.use(authenticate, authorizeAdmin);

// Dashboard
router.get("/dashboard", adminController.getDashboardStats);

// Product management
router.get("/products", adminController.getAdminProducts);
router.get("/products/:id", adminController.getAdminProductById);
router.patch("/products/:id/activate", adminController.activateProduct);
router.patch("/products/:id/deactivate", adminController.deactivateProduct);
router.patch(
  "/products/:id/approval",
  validate(updateProductApprovalSchema),
  adminController.updateProductApproval
);

// Review moderation
router.get("/reviews", adminReviewController.getAdminReviews);

router.patch(
  "/reviews/:reviewId/status",
  validate(updateReviewStatusSchema),
  adminReviewController.updateReviewStatus
);

router.patch(
  "/reviews/:reviewId/reply",
  validate(replyReviewSchema),
  adminReviewController.replyToReview
);

// Order management
router.get("/orders", adminOrderController.getAdminOrders);

router.get(
  "/orders/:orderId",
  adminOrderController.getAdminOrderById
);

router.patch(
  "/orders/:orderId/status",
  validate(updateAdminOrderStatusSchema),
  adminOrderController.updateAdminOrderStatus
);

router.patch(
  "/orders/:orderId/cancel",
  validate(cancelAdminOrderSchema),
  adminOrderController.cancelAdminOrder
);

router.patch(
  "/orders/:orderId/items/:itemId/status",
  validate(updateOrderItemStatusSchema),
  adminOrderController.updateAdminOrderItemStatus
);

// Returns and refunds
router.get("/returns", adminReturnController.getReturns);

router.get(
  "/returns/:returnId",
  adminReturnController.getReturnById
);

router.patch(
  "/returns/:returnId/approve",
  validate(approveReturnSchema),
  adminReturnController.approveReturn
);

router.patch(
  "/returns/:returnId/reject",
  validate(rejectReturnSchema),
  adminReturnController.rejectReturn
);

router.post(
  "/orders/:orderId/items/:itemId/refund",
  validate(directRefundSchema),
  adminReturnController.refundOrderItem
);

// Customer management
router.get(
  "/customers",
  adminCustomerController.getAdminCustomers
);

router.get(
  "/customers/:customerId",
  adminCustomerController.getAdminCustomerById
);

router.patch(
  "/customers/:customerId/status",
  adminCustomerController.updateCustomerStatus
);

// All payouts across vendors (Admin)
router.get(
  "/payouts",
  authenticate,
  authorizeAdmin,
  adminVendorsController.getAdminPayouts
);

export default router;
