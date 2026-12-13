
import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import authorizeSuperAdmin from "../../middleware/superAdmin.middleware.js";
import validate from "../../middleware/validate.middleware.js";

import vendorLifecycleController from "../../controllers/vendor/vendor-lifecycle.controller.js";
import vendorCommissionController from "../../controllers/vendor/vendor-commission.controller.js";
import updateVendorCommissionSchema from "../../validators/vendor/vendor-commission.validator.js";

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

export default router;
