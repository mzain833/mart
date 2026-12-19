import reviewService from "../../services/review/review.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getProductReviews = async (req, res, next) => {
  try {
    const result = await reviewService.getProductReviews({
      slug: req.params.slug,
      query: req.query,
      viewerId: req.user?._id || null,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Product reviews retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const createReview = async (req, res, next) => {
  try {
    const result = await reviewService.createReview({
      slug: req.params.slug,
      userId: req.user._id,
      orderItemId: req.body.orderItemId,
      rating: req.body.rating,
      title: req.body.title,
      comment: req.body.comment,
    });

    return res.status(HTTP_STATUS.CREATED).json(
      new ApiResponse(
        HTTP_STATUS.CREATED,
        result,
        "Review submitted successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const updateReview = async (req, res, next) => {
  try {
    const result = await reviewService.updateReview({
      reviewId: req.params.reviewId,
      userId: req.user._id,
      rating: req.body.rating,
      title: req.body.title,
      comment: req.body.comment,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Review updated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const deleteReview = async (req, res, next) => {
  try {
    const result = await reviewService.deleteReview({
      reviewId: req.params.reviewId,
      userId: req.user._id,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Review deleted successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const reviewController = {
  createReview,
  deleteReview,
  getProductReviews,
  updateReview,
};

export default reviewController;
