
import mongoose from "mongoose";

const PRODUCT_APPROVAL_STATUSES = Object.freeze([
  "pending",
  "approved",
  "rejected",
]);

const PRODUCT_REVISION_STATUSES = Object.freeze([
  "pending",
  "rejected",
]);

const productImageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
      trim: true,
    },
    publicId: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const pendingRevisionSchema = new mongoose.Schema(
  {
    revisionNumber: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Revision number must be a safe integer.",
      },
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    category: {
      type: String,
      required: true,
      trim: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    images: {
      type: [productImageSchema],
      default: [],
      validate: {
        validator: (images) => images.length <= 8,
        message: "A product can have a maximum of 8 images.",
      },
    },
    badge: {
      type: String,
      default: null,
      trim: true,
      maxlength: 60,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    status: {
      type: String,
      enum: PRODUCT_REVISION_STATUSES,
      default: "pending",
      required: true,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const productSchema = new mongoose.Schema(
  {
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      default: null,
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: PRODUCT_APPROVAL_STATUSES,
      default: "approved",
      required: true,
      index: true,
    },
    pendingRevision: {
      type: pendingRevisionSchema,
      default: null,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
      index: true,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    images: {
      type: [productImageSchema],
      default: [],
      validate: {
        validator: (images) => images.length <= 8,
        message: "A product can have a maximum of 8 images.",
      },
    },
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Price must be a finite number.",
      },
    },
    compareAtPrice: {
      type: Number,
      default: null,
      min: 0,
      validate: {
        validator: (value) =>
          value === null || Number.isFinite(value),
        message: "Compare-at price must be a finite number.",
      },
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    reviewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Bayesian weighted score from published verified reviews. Drives
    // automatic catalog ranking; 0 until a real review is published.
    reviewScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    // Set only when stats are computed from real Review documents. Legacy
    // seed rating/reviewCount values are ignored until this is populated.
    reviewStatsSyncedAt: {
      type: Date,
      default: null,
    },
    badge: {
      type: String,
      default: null,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    stock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Stock must be a safe integer.",
      },
    },
    isNewArrival: {
      type: Boolean,
      default: false,
    },
    bestSeller: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

// SKU uniqueness is scoped to a vendor.
// Legacy products without vendorId remain compatible during migration.
productSchema.index(
  { vendorId: 1, sku: 1 },
  {
    unique: true,
    partialFilterExpression: {
      vendorId: { $type: "objectId" },
    },
    name: "vendor_sku_unique",
  }
);

productSchema.index({ isActive: 1, createdAt: -1 });
productSchema.index({ reviewScore: -1, reviewCount: -1 });
productSchema.index({ approvalStatus: 1, isActive: 1 });
productSchema.index({ vendorId: 1, isActive: 1, approvalStatus: 1 });
productSchema.index({ name: "text", description: "text" });

const Product = mongoose.model("Product", productSchema);

export {
  PRODUCT_APPROVAL_STATUSES,
  PRODUCT_REVISION_STATUSES,
};

export default Product;
