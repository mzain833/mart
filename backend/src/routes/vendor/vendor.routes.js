import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import validate from "../../middleware/validate.middleware.js";

import vendorController from "../../controllers/vendor/vendor.controller.js";
import {
  createVendorApplicationSchema,
} from "../../validators/vendor/vendor.validator.js";

const router = Router();

router.post(
  "/",
  authenticate,
  validate(createVendorApplicationSchema),
  vendorController.createVendorApplication
);

export default router;