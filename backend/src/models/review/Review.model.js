import mongoose from "mongoose";

// Customer product reviews are created only from a delivered order line
// (verified purchase). Reviews publish immediately and admins can hide or
// restore them later; hidden reviews are excluded from public reads and
// product rating aggregates.
const REVIEW_STATUSES = Object.freeze([
  "published",
  "hidden",
]);

const adminReplySchema = new mongoose.Schema(
  {
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    repliedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    repliedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const reviewSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      immutable: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      immutable: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      immutable: true,
    },
    orderItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "OrderItem",
      required: true,
      immutable: true,
    },
    // Snapshots keep moderation readable if the order or catalog changes.
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
      immutable: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
      immutable: true,
    },
    productSku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
      immutable: true,
    },
    productSlug: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
      immutable: true,
    },
    productImage: {
      type: String,
      trim: true,
      immutable: true,
    },
    // Public reviewers are shown in a privacy-preserving short form.
    reviewerName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      immutable: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: "Rating must be a whole number from 1 to 5.",
      },
    },
    title: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 1500,
    },
    status: {
      type: String,
      enum: REVIEW_STATUSES,
      default: "published",
      required: true,
      index: true,
    },
    adminReply: {
      type: adminReplySchema,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

// One review per delivered order line. Purchases of the same product in
// separate orders can each be reviewed.
reviewSchema.index(
  { orderItemId: 1 },
  {
    unique: true,
    name: "unique_review_order_item",
  }
);
reviewSchema.index({ productId: 1, status: 1, createdAt: -1 });
reviewSchema.index({ productId: 1, status: 1, rating: -1 });
reviewSchema.index({ customerId: 1, createdAt: -1 });
reviewSchema.index({ status: 1, createdAt: -1 });

const Review = mongoose.model("Review", reviewSchema);

export { REVIEW_STATUSES };
export default Review;
