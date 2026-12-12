
import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import authorizeSuperAdmin from "../../middleware/superAdmin.middleware.js";

import vendorLifecycleController from "../../controllers/vendor/vendor-lifecycle.controller.js";

const router = Router();

router.patch(
  "/:id/status",
  authenticate,
  authorizeSuperAdmin,
  vendorLifecycleController.updateVendorStatus
);

export default router;
