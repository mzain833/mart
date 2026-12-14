import mongoose from "mongoose";

// Append-only audit trail for privileged marketplace actions. Records never
// contain secrets, payout account details or credentials.
const auditEventSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      immutable: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
      immutable: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    before: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    after: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
      immutable: true,
    },
    requestId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: "",
      immutable: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    versionKey: false,
    strict: "throw",
  }
);

auditEventSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditEventSchema.index({ actorId: 1, createdAt: -1 });
auditEventSchema.index({ action: 1, createdAt: -1 });

const AuditEvent = mongoose.model("AuditEvent", auditEventSchema);

export default AuditEvent;
