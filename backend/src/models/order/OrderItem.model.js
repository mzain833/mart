
import mongoose from "mongoose";

import { ORDER_ITEM_STATUSES } from "../../utils/orderStatus.js";
import { COMMISSION_SOURCE_VALUES } from "../../utils/commission.js";

const orderItemHistorySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: [...ORDER_ITEM_STATUSES, null],
      default: null,
    },
    status: {
      type: String,
      enum: ORDER_ITEM_STATUSES,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    changedAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    _id: false,
  }
);

const orderItemRefundSchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      validate: {
        validator: (value) =>
          Number.isFinite(value) && value > 0,
        message: "Refund amount must be a positive number.",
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
    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    refundedAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
    ledgerEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VendorLedger",
      default: null,
      immutable: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const orderItemSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      immutable: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      immutable: true,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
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
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Quantity must be a safe integer.",
      },
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Unit price must be a finite number.",
      },
      immutable: true,
    },
    discount: {
      type: Number,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Discount must be a finite number.",
      },
      immutable: true,
    },
    commissionRate: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      validate: {
        validator: (value) => {
          if (!value) return false;

          const rate = Number(value.toString());

          return (
            Number.isFinite(rate) &&
            rate >= 0 &&
            rate <= 1
          );
        },
        message: "Commission rate must be between 0 and 1.",
      },
      immutable: true,
    },
    // Which precedence level supplied commissionRate when the order was
    // placed: vendor override, category override or platform default.
    // Defaults to "vendor" for historical/backfilled items that predate it.
    commissionSource: {
      type: String,
      enum: COMMISSION_SOURCE_VALUES,
      default: "vendor",
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ORDER_ITEM_STATUSES,
      default: "placed",
      required: true,
      index: true,
    },
    history: {
      type: [orderItemHistorySchema],
      default: [],
    },
    sourceLineKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      immutable: true,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    // Refund bookkeeping. Successful refunds also append a negative ledger
    // entry, except for items that never accrued earnings (cancelled before
    // delivery).
    refundedAmount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Refunded amount must be a finite number.",
      },
    },
    refunds: {
      type: [orderItemRefundSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

orderItemSchema.index({ orderId: 1 });

orderItemSchema.index({
  vendorId: 1,
  status: 1,
});

orderItemSchema.index({
  vendorId: 1,
  orderId: 1,
});

orderItemSchema.index({
  vendorId: 1,
  createdAt: -1,
});

orderItemSchema.index(
  {
    orderId: 1,
    sourceLineKey: 1,
  },
  {
    unique: true,
    name: "unique_order_source_line",
  }
);

const OrderItem = mongoose.model("OrderItem", orderItemSchema);

export { ORDER_ITEM_STATUSES };
export default OrderItem;
