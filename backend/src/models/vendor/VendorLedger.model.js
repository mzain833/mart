import mongoose from "mongoose";

// Append-only vendor earnings ledger.
//
// One `sale` entry is written when an order item is delivered. Refunds and
// post-delivery cancellations append a `reversal` entry instead of editing the
// original entry. Amounts are signed: sales are positive and reversals are
// negative, so balances are a plain sum. Entries are never updated or deleted.
const VENDOR_LEDGER_ENTRY_TYPES = Object.freeze(["sale", "reversal"]);

const vendorLedgerSchema = new mongoose.Schema(
  {
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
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
    entryType: {
      type: String,
      enum: VENDOR_LEDGER_ENTRY_TYPES,
      required: true,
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
    // Item value after discounts, excluding shipping and tax.
    gross: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isFinite,
        message: "Gross amount must be a finite number.",
      },
      immutable: true,
    },
    commission: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isFinite,
        message: "Commission amount must be a finite number.",
      },
      immutable: true,
    },
    net: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isFinite,
        message: "Net amount must be a finite number.",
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

          return Number.isFinite(rate) && rate >= 0 && rate <= 1;
        },
        message: "Commission rate must be between 0 and 1.",
      },
      immutable: true,
    },
    availableAt: {
      type: Date,
      required: true,
      immutable: true,
    },
    // Deterministic idempotency key, for example `<orderItemId>:sale` or
    // `<orderItemId>:reversal:1`. The unique index guarantees a sale never
    // accrues twice for the same item.
    eventKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      immutable: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
      immutable: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  }
);

vendorLedgerSchema.index(
  { eventKey: 1 },
  { unique: true, name: "unique_vendor_ledger_event" }
);

vendorLedgerSchema.index({
  vendorId: 1,
  availableAt: 1,
  entryType: 1,
});

vendorLedgerSchema.index({ vendorId: 1, createdAt: -1 });

vendorLedgerSchema.index({ orderItemId: 1 });

vendorLedgerSchema.index({ orderId: 1 });

const VendorLedger = mongoose.model(
  "VendorLedger",
  vendorLedgerSchema
);

export { VENDOR_LEDGER_ENTRY_TYPES };
export default VendorLedger;
