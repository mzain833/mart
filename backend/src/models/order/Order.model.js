
import mongoose from "mongoose";

import { ORDER_STATUSES } from "../../utils/orderStatus.js";

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true,
      },
      sku: { type: String, required: true, trim: true, uppercase: true },
      name: { type: String, required: true, trim: true },
      slug: { type: String, required: true, trim: true },
      image: { type: String, required: true, trim: true },
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
    },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    addressLine1: { type: String, required: true, trim: true },
    addressLine2: { type: String, default: "", trim: true },
    city: { type: String, required: true, trim: true },
    area: { type: String, default: "", trim: true },
    province: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const shippingSnapshotSchema = new mongoose.Schema(
  {
    zoneId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ShippingZone",
      required: true,
    },
    zoneName: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    province: { type: String, required: true, trim: true },
    area: { type: String, required: true, trim: true },
    deliveryFee: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true, enum: ORDER_STATUSES },
    previousStatus: {
      type: String,
      enum: [...ORDER_STATUSES, null],
      default: null,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    timestamp: { type: Date, default: Date.now },
    note: { type: String, default: "", trim: true, maxlength: 500 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    guestAccessTokenHash: {
      type: String,
      default: null,
      select: false,
    },

    // Idempotency metadata. Optional for legacy orders.
    idempotencyScope: {
      type: String,
      default: undefined,
      select: false,
    },
    idempotencyKey: {
      type: String,
      default: undefined,
      select: false,
    },
    idempotencyRequestHash: {
      type: String,
      default: undefined,
      select: false,
    },
    guestAccessTokenEncrypted: {
      type: String,
      default: undefined,
      select: false,
    },

    customer: { type: customerSchema, required: true },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (items) => items.length > 0,
        message: "An order must contain at least one product.",
      },
    },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    shipping: { type: shippingSnapshotSchema, required: true },
    total: { type: Number, required: true, min: 0 },
    deliveryMethod: {
      type: String,
      required: true,
      enum: ["standard", "express"],
    },
    paymentMethod: {
      type: String,
      required: true,
      enum: ["cod"],
    },
    paymentStatus: {
      type: String,
      enum: [
        "pending",
        "paid",
        "failed",
        "partially_refunded",
        "refunded",
      ],
      default: "pending",
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "placed",
      index: true,
    },
    statusHistory: { type: [statusHistorySchema], default: [] },
    cancellationReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    // Total value of order lines that were cancelled by a vendor or admin.
    // The parent subtotal/total are reduced by the same amount, keeping the
    // original order value auditable.
    cancelledItemsTotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Total value of delivered order lines that have been refunded. Mirrors
    // the per-item refundedAmount totals and drives paymentStatus.
    refundedItemsTotal: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ guestAccessTokenHash: 1 });
orderSchema.index({ "customer.email": 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

// Legacy documents without an idempotency key are excluded.
orderSchema.index(
  { idempotencyScope: 1, idempotencyKey: 1 },
  {
    unique: true,
    name: "unique_order_idempotency_scope_key",
    partialFilterExpression: {
      idempotencyScope: { $type: "string" },
      idempotencyKey: { $type: "string" },
    },
  }
);

const Order = mongoose.model("Order", orderSchema);

export default Order;
