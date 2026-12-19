import mongoose from "mongoose";

import Review, {
  REVIEW_STATUSES,
} from "../../models/review/Review.model.js";
import Product from "../../models/product/Product.model.js";
import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import User from "../../models/user/User.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import auditService from "../audit/audit.service.js";
import { applyPublicVisibility } from "../product/product.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_PUBLIC_LIMIT = 5;
const DEFAULT_ADMIN_LIMIT = 12;
const MAX_LIMIT = 50;
const MAX_ADMIN_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;

// Bayesian prior keeps ranking stable for products with very few reviews.
// More positive reviews pull a product towards its real average and above
// lightly reviewed products with a similar score.
const BAYESIAN_PRIOR_COUNT = 5;
const BAYESIAN_PRIOR_MEAN = 3.5;

const PUBLIC_SORT_OPTIONS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  highest: { rating: -1, createdAt: -1, _id: -1 },
  lowest: { rating: 1, createdAt: -1, _id: -1 },
});

const throwBadRequest = (message) => {
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, message);
};

const assertObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    throwBadRequest(`Invalid ${label}.`);
  }
};

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseInteger = (value, field, min, max) => {
  const parsed = Number(value);

  if (
    value === "" ||
    value === null ||
    !Number.isSafeInteger(parsed) ||
    parsed < min ||
    parsed > max
  ) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  return parsed;
};

const parseRatingFilter = (value) => {
  if (value === undefined) return undefined;

  const parsed = parseInteger(value, "Rating filter", 1, 5);
  return parsed;
};

const assertAllowedQueryFields = (query, allowedFields) => {
  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throwBadRequest(`Unsupported query parameter: ${field}.`);
    }
  }
};

const normalizePublicReviewQuery = (query = {}) => {
  assertAllowedQueryFields(
    query,
    new Set(["page", "limit", "sort", "rating"])
  );

  const page =
    query.page === undefined
      ? DEFAULT_PAGE
      : parseInteger(query.page, "Page", 1, 1000000);

  const limit =
    query.limit === undefined
      ? DEFAULT_PUBLIC_LIMIT
      : parseInteger(query.limit, "Limit", 1, MAX_LIMIT);

  const sort = query.sort || "newest";

  if (
    typeof sort !== "string" ||
    !Object.hasOwn(PUBLIC_SORT_OPTIONS, sort)
  ) {
    throwBadRequest("Invalid review sorting option.");
  }

  return {
    page,
    limit,
    sort,
    rating: parseRatingFilter(query.rating),
  };
};

const normalizeAdminReviewQuery = (query = {}) => {
  assertAllowedQueryFields(
    query,
    new Set([
      "status",
      "rating",
      "productId",
      "search",
      "page",
      "limit",
    ])
  );

  if (
    query.search !== undefined &&
    typeof query.search !== "string"
  ) {
    throwBadRequest("Search must be a valid string.");
  }

  if (
    query.productId !== undefined &&
    typeof query.productId !== "string"
  ) {
    throwBadRequest("Invalid product filter.");
  }

  const search = query.search?.trim();

  if (search && search.length > MAX_SEARCH_LENGTH) {
    throwBadRequest("Search query is too long.");
  }

  const status = query.status ?? "all";

  if (
    typeof status !== "string" ||
    (status !== "all" && !REVIEW_STATUSES.includes(status))
  ) {
    throwBadRequest("Invalid review status filter.");
  }

  let productId;

  if (query.productId !== undefined && query.productId !== "") {
    if (!mongoose.isValidObjectId(query.productId)) {
      throwBadRequest("Invalid product filter.");
    }

    productId = query.productId;
  }

  return {
    status,
    search,
    productId,
    rating: parseRatingFilter(query.rating),
    page:
      query.page === undefined
        ? DEFAULT_PAGE
        : parseInteger(query.page, "Page", 1, 1000000),
    limit:
      query.limit === undefined
        ? DEFAULT_ADMIN_LIMIT
        : parseInteger(query.limit, "Limit", 1, MAX_ADMIN_LIMIT),
  };
};

const roundRating = (value) =>
  Math.round((Number(value) || 0) * 100) / 100;

/**
 * Privacy-preserving public reviewer name: first name plus the last-name
 * initial, for example "Ayesha K.".
 */
export const formatReviewerName = (fullName) => {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return "Verified Buyer";

  const firstName = parts[0].slice(0, 40);

  if (parts.length === 1) return firstName;

  const lastInitial = parts[parts.length - 1]
    .charAt(0)
    .toUpperCase();

  return `${firstName} ${lastInitial}.`;
};

/**
 * Bayesian weighted rating used for automatic catalog ranking. Products
 * without real published reviews score 0 so they never outrank reviewed
 * products just because of an empty prior.
 */
export const calculateReviewScore = (rating, reviewCount) => {
  const count = Number(reviewCount) || 0;

  if (count <= 0) return 0;

  const average = Math.min(
    5,
    Math.max(0, Number(rating) || 0)
  );
  const score =
    (count / (count + BAYESIAN_PRIOR_COUNT)) * average +
    (BAYESIAN_PRIOR_COUNT / (count + BAYESIAN_PRIOR_COUNT)) *
      BAYESIAN_PRIOR_MEAN;

  return Math.round(score * 10000) / 10000;
};

const serializeAdminReply = (adminReply) => {
  if (!adminReply?.message) return null;

  return {
    message: adminReply.message,
    repliedAt: adminReply.repliedAt || null,
  };
};

const serializePublicReview = (review, viewerId = null) => ({
  _id: review._id,
  rating: review.rating,
  title: review.title || "",
  comment: review.comment,
  reviewerName: review.reviewerName,
  verifiedPurchase: true,
  isOwn: Boolean(
    viewerId &&
      String(review.customerId) === String(viewerId)
  ),
  adminReply: serializeAdminReply(review.adminReply),
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
});

const serializeOwnReview = (review) => ({
  _id: review._id,
  product: {
    _id: review.productId,
    name: review.productName,
    sku: review.productSku,
    slug: review.productSlug,
    image: review.productImage || "",
  },
  orderNumber: review.orderNumber,
  rating: review.rating,
  title: review.title || "",
  comment: review.comment,
  status: review.status,
  adminReply: serializeAdminReply(review.adminReply),
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
});

const serializeAdminReview = (review) => ({
  _id: review._id,
  product: {
    _id: review.productId,
    name: review.productName,
    sku: review.productSku,
    slug: review.productSlug,
    image: review.productImage || "",
  },
  orderNumber: review.orderNumber,
  reviewerName: review.reviewerName,
  rating: review.rating,
  title: review.title || "",
  comment: review.comment,
  status: review.status,
  verifiedPurchase: true,
  adminReply: serializeAdminReply(review.adminReply),
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
});

/**
 * Recomputes denormalized rating stats on the product from the authoritative
 * published reviews. Runs inside the caller's transaction when provided.
 */
const recomputeProductReviewStats = async (
  productId,
  { session } = {}
) => {
  const aggregate = Review.aggregate([
    {
      $match: {
        productId: new mongoose.Types.ObjectId(
          String(productId)
        ),
        status: "published",
      },
    },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        average: { $avg: "$rating" },
      },
    },
  ]);

  if (session) {
    aggregate.session(session);
  }

  const rows = await aggregate;
  const reviewCount = rows[0]?.count || 0;
  const rating = reviewCount
    ? roundRating(rows[0]?.average)
    : 0;

  await Product.updateOne(
    { _id: productId },
    {
      $set: {
        rating,
        reviewCount,
        reviewScore: calculateReviewScore(
          rating,
          reviewCount
        ),
        reviewStatsSyncedAt: new Date(),
      },
    },
    session ? { session } : undefined
  );

  return {
    rating,
    reviewCount,
    reviewScore: calculateReviewScore(
      rating,
      reviewCount
    ),
  };
};

const findPublicProduct = async (slug) => {
  if (typeof slug !== "string" || !slug.trim()) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  const filter = await applyPublicVisibility({
    slug: slug.trim(),
    isActive: true,
  });
  const product = await Product.findOne(filter)
    .select(
      "_id slug sku name image rating reviewCount reviewScore reviewStatsSyncedAt"
    )
    .lean();

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  return product;
};

/**
 * Delivered, not-yet-reviewed order lines owned by the user for a product.
 */
const getEligibleOrderItems = async ({
  userId,
  productId,
}) => {
  const orders = await Order.find({
    user: userId,
    "items.product.productId": productId,
  })
    .select("_id orderNumber")
    .lean();

  if (orders.length === 0) return [];

  const orderIds = orders.map((order) => order._id);
  const items = await OrderItem.find({
    orderId: { $in: orderIds },
    productId,
    status: "delivered",
  })
    .select("_id orderId deliveredAt createdAt")
    .sort({ deliveredAt: -1, createdAt: -1 })
    .lean();

  if (items.length === 0) return [];

  const existingReviews = await Review.find({
    orderItemId: { $in: items.map((item) => item._id) },
  })
    .select("orderItemId")
    .lean();

  const reviewedItemIds = new Set(
    existingReviews.map((review) =>
      String(review.orderItemId)
    )
  );
  const orderNumbers = new Map(
    orders.map((order) => [
      String(order._id),
      order.orderNumber,
    ])
  );

  return items
    .filter(
      (item) => !reviewedItemIds.has(String(item._id))
    )
    .map((item) => ({
      orderItemId: item._id,
      orderNumber:
        orderNumbers.get(String(item.orderId)) || "",
      deliveredAt: item.deliveredAt || null,
    }));
};

const getProductReviews = async ({
  slug,
  query = {},
  viewerId = null,
}) => {
  const { page, limit, sort, rating } =
    normalizePublicReviewQuery(query);

  const product = await findPublicProduct(slug);

  const filter = {
    productId: product._id,
    status: "published",
  };

  if (rating !== undefined) {
    filter.rating = rating;
  }

  const [reviews, total, statsRows, eligibleItems] =
    await Promise.all([
      Review.find(filter)
        .sort(PUBLIC_SORT_OPTIONS[sort])
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
      Review.aggregate([
        {
          $match: {
            productId: product._id,
            status: "published",
          },
        },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  average: { $avg: "$rating" },
                  count: { $sum: 1 },
                },
              },
            ],
            distribution: [
              {
                $group: {
                  _id: "$rating",
                  count: { $sum: 1 },
                },
              },
            ],
          },
        },
      ]),
      viewerId
        ? getEligibleOrderItems({
            userId: viewerId,
            productId: product._id,
          })
        : Promise.resolve([]),
    ]);

  const stats = statsRows[0] || {
    summary: [],
    distribution: [],
  };
  const summaryRow = stats.summary[0];
  const distributionCounts = new Map(
    stats.distribution.map((entry) => [
      entry._id,
      entry.count,
    ])
  );
  const distribution = [5, 4, 3, 2, 1].map(
    (star) => ({
      rating: star,
      count: distributionCounts.get(star) || 0,
    })
  );
  const pages = total > 0 ? Math.ceil(total / limit) : 0;

  return {
    summary: {
      average: summaryRow
        ? roundRating(summaryRow.average)
        : 0,
      count: summaryRow?.count || 0,
      distribution,
    },
    reviews: reviews.map((review) =>
      serializePublicReview(review, viewerId)
    ),
    pagination: {
      page,
      limit,
      total,
      pages,
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
    viewer: {
      authenticated: Boolean(viewerId),
      canReview: eligibleItems.length > 0,
      eligibleItems,
    },
  };
};

const createReview = async ({
  slug,
  userId,
  orderItemId,
  rating,
  title = "",
  comment,
}) => {
  assertObjectId(userId, "user ID");
  assertObjectId(orderItemId, "order item reference");

  const product = await findPublicProduct(slug);
  const normalizedTitle = String(title || "").trim();

  const session = await mongoose.startSession();
  let createdReview;

  try {
    try {
      await session.withTransaction(async () => {
        const orderItem = await OrderItem.findOne({
          _id: orderItemId,
          productId: product._id,
        }).session(session);

        if (!orderItem) {
          throw new ApiError(
            HTTP_STATUS.NOT_FOUND,
            "We couldn't find this purchase for this product."
          );
        }

        const order = await Order.findOne({
          _id: orderItem.orderId,
          user: userId,
        })
          .select("_id orderNumber user")
          .session(session);

        if (!order) {
          throw new ApiError(
            HTTP_STATUS.FORBIDDEN,
            "Only verified buyers can review this product."
          );
        }

        if (orderItem.status !== "delivered") {
          throw new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            "You can review this product once your order has been delivered."
          );
        }

        const existing = await Review.findOne({
          orderItemId: orderItem._id,
        })
          .select("_id")
          .session(session);

        if (existing) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            "You have already reviewed this item."
          );
        }

        const user = await User.findById(userId)
          .select("fullName")
          .session(session)
          .lean();

        if (!user) {
          throw new ApiError(
            HTTP_STATUS.UNAUTHORIZED,
            "Authentication required. Please sign in."
          );
        }

        const [created] = await Review.create(
          [
            {
              productId: product._id,
              vendorId: orderItem.vendorId || null,
              customerId: userId,
              orderId: order._id,
              orderItemId: orderItem._id,
              orderNumber: order.orderNumber,
              productName: product.name || "Product",
              productSku: product.sku || orderItem.sku,
              productSlug: product.slug,
              productImage: product.image || "",
              reviewerName: formatReviewerName(
                user.fullName
              ),
              rating,
              title: normalizedTitle,
              comment: String(comment || "").trim(),
              status: "published",
            },
          ],
          { session }
        );

        await recomputeProductReviewStats(product._id, {
          session,
        });

        createdReview = created;
      });
    } catch (error) {
      if (error?.code === 11000) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "You have already reviewed this item."
        );
      }

      throw error;
    }
  } finally {
    await session.endSession();
  }

  return {
    review: serializeOwnReview(createdReview),
  };
};

const updateReview = async ({
  reviewId,
  userId,
  rating,
  title,
  comment,
}) => {
  assertObjectId(reviewId, "review ID");
  assertObjectId(userId, "user ID");

  const updates = {};

  if (rating !== undefined) updates.rating = rating;
  if (title !== undefined) {
    updates.title = String(title).trim();
  }
  if (comment !== undefined) {
    updates.comment = String(comment).trim();
  }

  if (Object.keys(updates).length === 0) {
    throwBadRequest(
      "Please provide at least one field to update."
    );
  }

  const session = await mongoose.startSession();
  let updatedReview;

  try {
    await session.withTransaction(async () => {
      const review = await Review.findOne({
        _id: reviewId,
        customerId: userId,
      }).session(session);

      if (!review) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Review not found."
        );
      }

      Object.assign(review, updates);
      await review.save({ session });

      await recomputeProductReviewStats(
        review.productId,
        { session }
      );

      updatedReview = review;
    });
  } finally {
    await session.endSession();
  }

  return {
    review: serializeOwnReview(updatedReview),
  };
};

const deleteReview = async ({ reviewId, userId }) => {
  assertObjectId(reviewId, "review ID");
  assertObjectId(userId, "user ID");

  const session = await mongoose.startSession();
  let deletedReview;

  try {
    await session.withTransaction(async () => {
      const review = await Review.findOneAndDelete({
        _id: reviewId,
        customerId: userId,
      }).session(session);

      if (!review) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Review not found."
        );
      }

      await recomputeProductReviewStats(
        review.productId,
        { session }
      );

      deletedReview = review;
    });
  } finally {
    await session.endSession();
  }

  return {
    reviewId: deletedReview._id,
  };
};

/**
 * Own reviews keyed by order item ID for customer order detail responses.
 */
const getReviewsForOrderItems = async ({
  userId,
  orderItemIds = [],
}) => {
  const map = new Map();

  if (!userId || orderItemIds.length === 0) {
    return map;
  }

  const reviews = await Review.find({
    customerId: userId,
    orderItemId: { $in: orderItemIds },
  })
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  for (const review of reviews) {
    map.set(
      String(review.orderItemId),
      serializeOwnReview(review)
    );
  }

  return map;
};

const listAdminReviews = async (query = {}) => {
  const {
    status,
    rating,
    productId,
    search,
    page,
    limit,
  } = normalizeAdminReviewQuery(query);

  const filter = {};

  if (status !== "all") {
    filter.status = status;
  }

  if (rating !== undefined) {
    filter.rating = rating;
  }

  if (productId) {
    filter.productId = productId;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { productName: regex },
      { productSku: regex },
      { reviewerName: regex },
      { orderNumber: regex },
      { title: regex },
      { comment: regex },
    ];
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  return {
    reviews: reviews.map(serializeAdminReview),
    pagination: {
      page,
      limit,
      total,
      pages: total > 0 ? Math.ceil(total / limit) : 0,
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

const updateReviewStatus = async ({
  reviewId,
  status,
  adminId,
  reason = "",
  requestId = "",
}) => {
  assertObjectId(reviewId, "review ID");
  assertObjectId(adminId, "admin ID");

  if (!REVIEW_STATUSES.includes(status)) {
    throwBadRequest("Invalid review status.");
  }

  const normalizedReason = String(reason || "").trim();

  if (normalizedReason.length > 500) {
    throwBadRequest("Reason cannot exceed 500 characters.");
  }

  const session = await mongoose.startSession();
  let updatedReview;

  try {
    await session.withTransaction(async () => {
      const review = await Review.findById(
        reviewId
      ).session(session);

      if (!review) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Review not found."
        );
      }

      const previousStatus = review.status;

      if (previousStatus === status) {
        updatedReview = review;
        return;
      }

      review.status = status;
      await review.save({ session });

      await recomputeProductReviewStats(
        review.productId,
        { session }
      );

      await auditService.recordAuditEvent({
        actorId: adminId,
        action:
          status === "published"
            ? "review.published"
            : "review.hidden",
        entityType: "Review",
        entityId: review._id,
        before: { status: previousStatus },
        after: {
          status,
          productId: String(review.productId),
        },
        reason: normalizedReason,
        requestId,
        session,
      });

      updatedReview = review;
    });
  } finally {
    await session.endSession();
  }

  return {
    review: serializeAdminReview(updatedReview),
  };
};

const replyToReview = async ({
  reviewId,
  message,
  adminId,
  requestId = "",
}) => {
  assertObjectId(reviewId, "review ID");
  assertObjectId(adminId, "admin ID");

  const normalizedMessage = String(message ?? "").trim();

  if (normalizedMessage.length > 1000) {
    throwBadRequest("Reply cannot exceed 1000 characters.");
  }

  const session = await mongoose.startSession();
  let updatedReview;

  try {
    await session.withTransaction(async () => {
      const review = await Review.findById(
        reviewId
      ).session(session);

      if (!review) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Review not found."
        );
      }

      const previousReply = review.adminReply?.message || "";

      if (normalizedMessage) {
        review.adminReply = {
          message: normalizedMessage,
          repliedBy: adminId,
          repliedAt: new Date(),
        };
      } else {
        review.adminReply = null;
      }

      await review.save({ session });

      await auditService.recordAuditEvent({
        actorId: adminId,
        action: normalizedMessage
          ? "review.replied"
          : "review.reply_removed",
        entityType: "Review",
        entityId: review._id,
        before: { adminReply: previousReply },
        after: { adminReply: normalizedMessage },
        requestId,
        session,
      });

      updatedReview = review;
    });
  } finally {
    await session.endSession();
  }

  return {
    review: serializeAdminReview(updatedReview),
  };
};

const reviewService = {
  calculateReviewScore,
  createReview,
  deleteReview,
  formatReviewerName,
  getProductReviews,
  getReviewsForOrderItems,
  listAdminReviews,
  replyToReview,
  updateReview,
  updateReviewStatus,
};

export default reviewService;
