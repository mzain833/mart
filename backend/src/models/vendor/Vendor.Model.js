
import mongoose from "mongoose";

const VENDOR_STATUSES = Object.freeze([
  "pending",
  "approved",
  "rejected",
  "suspended",
]);

const vendorStatusHistorySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: [...VENDOR_STATUSES, null],
      default: null,
    },
    status: {
      type: String,
      enum: VENDOR_STATUSES,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const vendorCommissionHistorySchema = new mongoose.Schema(
  {
    previousRate: {
      type: Number,
      min: 0,
      max: 1,
      default: null,
    },
    rate: {
      type: Number,
      min: 0,
      max: 1,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    changedAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  { _id: false }
);

const VENDOR_PAYOUT_ACCOUNT_METHODS = Object.freeze([
  "bank_transfer",
  "easypaisa",
  "jazzcash",
]);

const VENDOR_PAYOUT_VERIFICATION_STATUSES = Object.freeze([
  "unverified",
  "verified",
]);

const vendorPayoutAccountSchema = new mongoose.Schema(
  {
    method: {
      type: String,
      enum: VENDOR_PAYOUT_ACCOUNT_METHODS,
      required: true,
    },
    accountTitle: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    providerName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    accountNumberEncrypted: {
      type: String,
      required: true,
    },
    accountNumberLast4: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 4,
    },
    verificationStatus: {
      type: String,
      enum: VENDOR_PAYOUT_VERIFICATION_STATUSES,
      default: "unverified",
      required: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { _id: false }
);

const vendorSchema = new mongoose.Schema(
  {
    businessName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },

    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    status: {
      type: String,
      enum: VENDOR_STATUSES,
      default: "pending",
      required: true,
      index: true,
    },

    // Optional vendor-specific override. Null inherits the category rate and
    // then the platform default rate. Existing vendors with an explicit value
    // (including the zero-commission legacy vendor) keep overriding them.
    commissionRate: {
      type: mongoose.Schema.Types.Decimal128,
      default: null,
      validate: {
        validator: (value) => {
          if (value === null || value === undefined) return true;

          const rate = Number(value.toString());
          return Number.isFinite(rate) && rate >= 0 && rate <= 1;
        },
        message: "Commission rate must be between 0 and 1.",
      },
    },

    payoutAccount: {
      type: vendorPayoutAccountSchema,
      default: undefined,
      select: false,
    },

    statusHistory: {
      type: [vendorStatusHistorySchema],
      default: [],
    },

    commissionHistory: {
      type: [vendorCommissionHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

vendorSchema.index({ slug: 1 }, { unique: true });
vendorSchema.index({ ownerId: 1 });
vendorSchema.index({ status: 1, createdAt: -1 });

const Vendor = mongoose.model("Vendor", vendorSchema);

export {
  VENDOR_PAYOUT_ACCOUNT_METHODS,
  VENDOR_PAYOUT_VERIFICATION_STATUSES,
  VENDOR_STATUSES,
};
export default Vendor;
