import { Router } from "express";

import authenticate from "../../middleware/auth/auth.middleware.js";
import authorizeVendor from "../../middleware/vendor/authorizeVendor.middleware.js";
import requireVendorSelfService from "../../middleware/vendor/vendor-self-service.middleware.js";
import validate from "../../middleware/validate.middleware.js";
import uploadProductImages from "../../middleware/upload.middleware.js";

import vendorProfileController from "../../controllers/vendor/vendor-profile.controller.js";
import vendorProductController from "../../controllers/vendor/vendor-product.controller.js";
import {
  updateVendorProfileSchema,
} from "../../validators/vendor/vendor-profile.validator.js";
import {
  createVendorProductSchema,
  updateVendorProductSchema,
} from "../../validators/vendor/vendor-product.validator.js";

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

export default router;
