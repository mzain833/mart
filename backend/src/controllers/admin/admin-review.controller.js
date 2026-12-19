import reviewService from "../../services/review/review.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getAdminReviews = async (req, res, next) => {
  try {
    const result = await reviewService.listAdminReviews(
      req.query
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Reviews retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const updateReviewStatus = async (req, res, next) => {
  try {
    const result = await reviewService.updateReviewStatus({
      reviewId: req.params.reviewId,
      status: req.body.status,
      adminId: req.user._id,
      reason: req.body.reason,
      requestId: req.id || "",
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Review status updated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const replyToReview = async (req, res, next) => {
  try {
    const result = await reviewService.replyToReview({
      reviewId: req.params.reviewId,
      message: req.body.message,
      adminId: req.user._id,
      requestId: req.id || "",
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Review reply saved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const adminReviewController = {
  getAdminReviews,
  replyToReview,
  updateReviewStatus,
};

export default adminReviewController;
