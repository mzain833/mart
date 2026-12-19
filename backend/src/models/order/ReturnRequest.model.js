import mongoose from "mongoose";

// Customer-initiated return requests. A request is reviewed by an admin and,
// once approved, the refund is recorded against the OrderItem and the vendor
// ledger. Only one request may be open for an order item at a time.
const RETURN_REQUEST_STATUSES = Object.freeze([
  "pending",
  "refunded",
  "rejected",
  "cancelled",
]);

const RETURN_REQUEST_SOURCES = Object.freeze([
  "customer",
  "admin",
]);

const returnRequestSchema = new mongoose.Schema(
  {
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
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      immutable: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    // Snapshots keep the request readable after catalog or order changes.
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      immutable: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
      immutable: true,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
      immutable: true,
    },
    image: {
      type: String,
      trim: true,
      default: "",
      immutable: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Quantity must be a safe integer.",
      },
      immutable: true,
    },
    // Item value snapshot at request time. Refunds are always for the full
    // remaining line value, never a partial amount.
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Return amount must be a finite number.",
      },
      immutable: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 500,
      immutable: true,
    },
    status: {
      type: String,
      enum: RETURN_REQUEST_STATUSES,
      default: "pending",
      required: true,
      index: true,
    },
    source: {
      type: String,
      enum: RETURN_REQUEST_SOURCES,
      default: "customer",
      required: true,
      immutable: true,
    },
    restock: {
      type: Boolean,
      default: true,
    },
    decisionNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    decidedAt: {
      type: Date,
      default: null,
    },
    refundAmount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Refund amount must be a finite number.",
      },
    },
    refundedAt: {
      type: Date,
      default: null,
    },
    ledgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VendorLedger",
      default: null,
    },
    // Set to `<orderItemId>:active` while the request is pending so the unique
    // index blocks duplicate open requests without blocking later re-requests
    // after a rejection or cancellation.
    activeKey: {
      type: String,
      trim: true,
      maxlength: 80,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

returnRequestSchema.index({ status: 1, createdAt: -1 });
returnRequestSchema.index({ userId: 1, createdAt: -1 });
returnRequestSchema.index({ orderId: 1, createdAt: -1 });
returnRequestSchema.index({ vendorId: 1, createdAt: -1 });
returnRequestSchema.index(
  { activeKey: 1 },
  {
    unique: true,
    name: "unique_active_return_request",
    partialFilterExpression: { activeKey: { $type: "string" } },
  }
);

const ReturnRequest = mongoose.model(
  "ReturnRequest",
  returnRequestSchema
);

export { RETURN_REQUEST_SOURCES, RETURN_REQUEST_STATUSES };
export default ReturnRequest;
