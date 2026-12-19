
import { Router } from "express";

import productController from "../../controllers/product/product.controller.js";
import reviewController from "../../controllers/review/review.controller.js";

import validate from "../../middleware/validate.middleware.js";
import authenticate from "../../middleware/auth/auth.middleware.js";
import optionalAuthenticate from "../../middleware/auth/optional-auth.middleware.js";
import authorizeAdmin from "../../middleware/admin.middleware.js";
import uploadProductImages from "../../middleware/upload.middleware.js";
import {
  createProductSchema,
  updateProductSchema,
} from "../../validators/product/product.validator.js";
import { createReviewSchema } from "../../validators/review/review.validator.js";

const router = Router();

// Public routes
router.get("/", productController.getProducts);
router.get("/categories", productController.getCategories);

// Product reviews (verified buyers only can submit)
router.get(
  "/:slug/reviews",
  optionalAuthenticate,
  reviewController.getProductReviews
);

router.post(
  "/:slug/reviews",
  authenticate,
  validate(createReviewSchema),
  reviewController.createReview
);

router.get("/:slug", productController.getProductBySlug);

// Admin routes

router.post(
  "/images",
  authenticate,
  authorizeAdmin,
  uploadProductImages,
  productController.uploadProductImages
);



router.post(
  "/",
  authenticate,
  authorizeAdmin,
  validate(createProductSchema),
  productController.createProduct
);

router.patch(
  "/:id",
  authenticate,
  authorizeAdmin,
  validate(updateProductSchema),
  productController.updateProduct
);

router.delete(
  "/:id",
  authenticate,
  authorizeAdmin,
  productController.deleteProduct
);

export default router;
