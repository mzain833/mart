import mongoose from "mongoose";

// One record per customer email event. The unique eventKey prevents the same
// lifecycle transition from sending a second email when a service is retried
// or triggered twice. Failed deliveries stay recorded with their error so
// operators can inspect them; a later re-trigger can reclaim the failed event.

const CUSTOMER_EMAIL_EVENT_TYPES = Object.freeze([
  "order.confirmation",
  "order.shipped",
  "order.delivered",
  "order.cancelled",
  "order.items_cancelled",
  "return.requested",
  "return.rejected",
  "return.refunded",
]);

const CUSTOMER_EMAIL_EVENT_STATUSES = Object.freeze([
  "processing",
  "sent",
  "failed",
]);

const customerEmailEventSchema = new mongoose.Schema(
  {
    eventKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    eventType: {
      type: String,
      required: true,
      enum: CUSTOMER_EMAIL_EVENT_TYPES,
      immutable: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
      index: true,
      immutable: true,
    },
    recipientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      immutable: true,
    },
    status: {
      type: String,
      enum: CUSTOMER_EMAIL_EVENT_STATUSES,
      default: "processing",
      required: true,
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Attempts must be a safe integer.",
      },
    },
    lastError: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

customerEmailEventSchema.index({ eventKey: 1 }, { unique: true });
customerEmailEventSchema.index({ status: 1, createdAt: 1 });

const CustomerEmailEvent = mongoose.model(
  "CustomerEmailEvent",
  customerEmailEventSchema
);

export {
  CUSTOMER_EMAIL_EVENT_STATUSES,
  CUSTOMER_EMAIL_EVENT_TYPES,
};
export default CustomerEmailEvent;
