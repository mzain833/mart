import { Router } from "express";

import reviewController from "../../controllers/review/review.controller.js";

import authenticate from "../../middleware/auth/auth.middleware.js";
import validate from "../../middleware/validate.middleware.js";
import { updateReviewSchema } from "../../validators/review/review.validator.js";

const router = Router();

router.patch(
  "/:reviewId",
  authenticate,
  validate(updateReviewSchema),
  reviewController.updateReview
);

router.delete(
  "/:reviewId",
  authenticate,
  reviewController.deleteReview
);

export default router;
