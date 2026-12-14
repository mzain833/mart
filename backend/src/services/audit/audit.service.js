import mongoose from "mongoose";

import AuditEvent from "../../models/audit/AuditEvent.model.js";

/**
 * Appends an immutable audit record. Callers pass the active transaction
 * session for financial actions so the record commits with the change.
 */
const recordAuditEvent = async ({
  actorId = null,
  action,
  entityType,
  entityId,
  before = null,
  after = null,
  reason = "",
  requestId = "",
  session,
}) => {
  const [event] = await AuditEvent.create(
    [
      {
        actorId:
          actorId && mongoose.isValidObjectId(actorId)
            ? actorId
            : null,
        action,
        entityType,
        entityId,
        before,
        after,
        reason: String(reason || "").trim(),
        requestId: String(requestId || "").trim(),
      },
    ],
    session ? { session } : undefined
  );

  return event;
};

const listEntityAuditEvents = async (
  entityType,
  entityId,
  { limit = 50 } = {}
) =>
  AuditEvent.find({ entityType, entityId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(Math.min(Math.max(Number(limit) || 50, 1), 200))
    .lean();

const auditService = {
  recordAuditEvent,
  listEntityAuditEvents,
};

export default auditService;
