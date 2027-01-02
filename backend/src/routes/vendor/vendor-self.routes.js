import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import authorizeVendor from "../../middleware/vendor/authorizeVendor.middleware.js";
import requireVendorSelfService from "../../middleware/vendor/vendor-self-service.middleware.js";
import validate from "../../middleware/validate.middleware.js";
import uploadProductImages from "../../middleware/upload.middleware.js";

import vendorProfileController from "../../controllers/vendor/vendor-profile.controller.js";
import vendorProductController from "../../controllers/vendor/vendor-product.controller.js";
import vendorOrderController from "../../controllers/vendor/vendor-order.controller.js";
import vendorStatsController from "../../controllers/vendor/vendor-stats.controller.js";
import vendorLedgerController from "../../controllers/vendor/vendor-ledger.controller.js";
import vendorPayoutController from "../../controllers/vendor/vendor-payout.controller.js";
import vendorPayoutAccountController from "../../controllers/vendor/vendor-payout-account.controller.js";
import {
  updateVendorProfileSchema,
} from "../../validators/vendor/vendor-profile.validator.js";
import {
  upsertPayoutAccountSchema,
} from "../../validators/vendor/vendor-payout-account.validator.js";
import {
  createVendorProductSchema,
  updateVendorProductSchema,
} from "../../validators/vendor/vendor-product.validator.js";
import { updateOrderItemStatusSchema } from "../../validators/order/order-item.validator.js";

const router = Router();

router.use(requireVendorSelfService);
router.use(authenticate, authorizeVendor);

// Vendor profile (API01)
router.get("/profile", vendorProfileController.getVendorProfile);
router.patch(
  "/profile",
  validate(updateVendorProfileSchema),
  vendorProfileController.updateVendorProfile
);

// Vendor products (API02)
router.get(
  "/products",
  vendorProductController.getVendorProducts
);

router.post(
  "/products/images",
  uploadProductImages,
  vendorProductController.uploadVendorProductImages
);

router.post(
  "/products",
  validate(createVendorProductSchema),
  vendorProductController.createVendorProduct
);

router.get(
  "/products/:id",
  vendorProductController.getVendorProductById
);

router.patch(
  "/products/:id",
  validate(updateVendorProductSchema),
  vendorProductController.updateVendorProduct
);

router.delete(
  "/products/:id",
  vendorProductController.deleteVendorProduct
);

// Vendor orders (API04)
router.get("/orders", vendorOrderController.getVendorOrders);

router.get(
  "/orders/:orderId",
  vendorOrderController.getVendorOrderById
);

router.patch(
  "/orders/:orderId/items/:itemId/status",
  validate(updateOrderItemStatusSchema),
  vendorOrderController.updateVendorOrderItemStatus
);

// Vendor stats (API06)
router.get("/stats", vendorStatsController.getVendorStats);

// Vendor ledger (FR-6)
router.get("/ledger", vendorLedgerController.getVendorLedger);

// Vendor payouts (API-07)
router.get("/payouts", vendorPayoutController.getVendorPayouts);

// Vendor payout account (P0-5)
router.get(
  "/payout-account",
  vendorPayoutAccountController.getOwnPayoutAccount
);
router.put(
  "/payout-account",
  validate(upsertPayoutAccountSchema),
  vendorPayoutAccountController.upsertOwnPayoutAccount
);

export default router;
