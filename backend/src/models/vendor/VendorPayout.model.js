import mongoose from "mongoose";

// Immutable payout records. A payout is recorded after the platform pays the
// vendor outside the system. Ledger entries are never edited; the allocation
// list points at the ledger entries the payout settles.
const VENDOR_PAYOUT_METHODS = Object.freeze([
  "bank_transfer",
  "easypaisa",
  "jazzcash",
  "cash",
  "other",
]);

const payoutAllocationSchema = new mongoose.Schema(
  {
    ledgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VendorLedger",
      required: true,
      immutable: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Allocation amount must be a finite number.",
      },
      immutable: true,
    },
  },
  { _id: false }
);

const vendorPayoutSchema = new mongoose.Schema(
  {
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      immutable: true,
    },
    amount: {
      type: Number,
      required: true,
      validate: {
        validator: (value) =>
          Number.isFinite(value) && value > 0,
        message: "Payout amount must be a positive number.",
      },
      immutable: true,
    },
    currency: {
      type: String,
      required: true,
      default: "PKR",
      uppercase: true,
      trim: true,
      maxlength: 3,
      immutable: true,
    },
    method: {
      type: String,
      enum: VENDOR_PAYOUT_METHODS,
      required: true,
      immutable: true,
    },
    externalReference: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
      immutable: true,
    },
    allocations: {
      type: [payoutAllocationSchema],
      required: true,
      validate: {
        validator: (allocations) =>
          Array.isArray(allocations) && allocations.length > 0,
        message: "A payout must allocate at least one ledger entry.",
      },
      immutable: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
      immutable: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
      immutable: true,
    },
    requestHash: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
      immutable: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

vendorPayoutSchema.index(
  { vendorId: 1, idempotencyKey: 1 },
  {
    unique: true,
    name: "unique_vendor_payout_idempotency_key",
  }
);

// A ledger entry can appear in at most one payout across the whole
// marketplace, which makes parallel payout requests safe.
vendorPayoutSchema.index(
  { "allocations.ledgerEntryId": 1 },
  {
    unique: true,
    name: "unique_payout_ledger_allocation",
    partialFilterExpression: {
      "allocations.ledgerEntryId": { $exists: true },
    },
  }
);

vendorPayoutSchema.index({ vendorId: 1, recordedAt: -1 });

vendorPayoutSchema.index({ externalReference: 1 });

const VendorPayout = mongoose.model(
  "VendorPayout",
  vendorPayoutSchema
);

export { VENDOR_PAYOUT_METHODS };
export default VendorPayout;
