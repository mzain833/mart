
import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import authorizeAdmin from "../../middleware/admin.middleware.js";
import authorizeSuperAdmin from "../../middleware/superAdmin.middleware.js";
import validate from "../../middleware/validate.middleware.js";

import vendorLifecycleController from "../../controllers/vendor/vendor-lifecycle.controller.js";
import vendorCommissionController from "../../controllers/vendor/vendor-commission.controller.js";
import adminVendorsController from "../../controllers/admin/admin-vendors.controller.js";
import vendorPayoutAccountController from "../../controllers/vendor/vendor-payout-account.controller.js";
import updateVendorCommissionSchema from "../../validators/vendor/vendor-commission.validator.js";
import recordVendorPayoutSchema from "../../validators/vendor/vendor-payout.validator.js";
import {
  revealPayoutAccountSchema,
  verifyPayoutAccountSchema,
} from "../../validators/vendor/vendor-payout-account.validator.js";

const router = Router();

router.patch(
  "/:id/status",
  authenticate,
  authorizeSuperAdmin,
  vendorLifecycleController.updateVendorStatus
);

router.patch(
  "/:id/commission",
  authenticate,
  authorizeSuperAdmin,
  validate(updateVendorCommissionSchema),
  vendorCommissionController.updateVendorCommission
);

// Admin vendor list (read-only)
router.get(
  "/",
  authenticate,
  authorizeAdmin,
  adminVendorsController.getAdminVendors
);

// Admin vendor detail + balance
router.get(
  "/:id",
  authenticate,
  authorizeAdmin,
  adminVendorsController.getAdminVendorById
);

// Admin vendor ledger
router.get(
  "/:id/ledger",
  authenticate,
  authorizeAdmin,
  adminVendorsController.getAdminVendorLedger
);

// Record a payout (Super-Admin only, idempotent)
router.post(
  "/:id/payouts",
  authenticate,
  authorizeSuperAdmin,
  validate(recordVendorPayoutSchema),
  adminVendorsController.recordAdminVendorPayout
);

// Vendor payout account (P0-5)
router.get(
  "/:id/payout-account",
  authenticate,
  authorizeAdmin,
  vendorPayoutAccountController.getAdminVendorPayoutAccount
);

router.patch(
  "/:id/payout-account/verification",
  authenticate,
  authorizeSuperAdmin,
  validate(verifyPayoutAccountSchema),
  vendorPayoutAccountController.verifyAdminVendorPayoutAccount
);

router.post(
  "/:id/payout-account/reveal",
  authenticate,
  authorizeSuperAdmin,
  validate(revealPayoutAccountSchema),
  vendorPayoutAccountController.revealAdminVendorPayoutAccount
);

export default router;
