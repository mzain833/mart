
import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import User from "../../models/user/User.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import auditService from "../../services/audit/audit.service.js";
import vendorNotificationService from "./vendor-notification.service.js";

const ALLOWED_TRANSITIONS = Object.freeze({
  pending: ["approved", "rejected"],
  approved: ["suspended"],
  rejected: [],
  suspended: ["approved"],
});

const USER_ROLE_CUSTOMER = "customer";
const USER_ROLE_VENDOR = "vendor";

// The vendor role is granted only when a Super-Admin approves the vendor.
// Rejection returns the applicant to a normal customer account so the same
// person can correct the application and submit it again.
const synchronizeOwnerAccount = async ({
  ownerId,
  vendorId,
  targetStatus,
  session,
}) => {
  const owner = await User.findById(ownerId)
    .select("_id role vendorId")
    .session(session)
    .lean();

  if (!owner) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "The vendor owner account no longer exists."
    );
  }

  const ownerVendorId = owner.vendorId?.toString() || null;

  if (targetStatus === "approved") {
    if (ownerVendorId && ownerVendorId !== vendorId.toString()) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        "The vendor owner is already linked to another vendor."
      );
    }

    if (
      ![USER_ROLE_CUSTOMER, USER_ROLE_VENDOR].includes(owner.role)
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        "The vendor owner account is not eligible for the vendor role."
      );
    }

    if (owner.role !== USER_ROLE_VENDOR || !ownerVendorId) {
      await User.updateOne(
        { _id: ownerId },
        {
          $set: {
            role: USER_ROLE_VENDOR,
            vendorId,
          },
        },
        { session, runValidators: true }
      );
    }

    return;
  }

  if (targetStatus === "rejected" && ownerVendorId === vendorId.toString()) {
    await User.updateOne(
      { _id: ownerId },
      {
        $set: {
          role: USER_ROLE_CUSTOMER,
          vendorId: null,
        },
      },
      { session, runValidators: true }
    );
  }
};

const transitionVendorStatus = async ({
  vendorId,
  targetStatus,
  changedBy,
  reason,
}) => {
  if (!mongoose.isValidObjectId(vendorId)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid vendor ID."
    );
  }

  if (!mongoose.isValidObjectId(changedBy)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid administrator identity."
    );
  }

  const normalizedReason = String(reason || "").trim();

  if (normalizedReason.length < 5 || normalizedReason.length > 1000) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Reason must contain 5 to 1000 characters."
    );
  }

  const session = await mongoose.startSession();

  let transitionedVendor;

  try {
    transitionedVendor = await session.withTransaction(async () => {
      const vendor = await Vendor.findById(vendorId)
        .select("_id status ownerId")
        .session(session)
        .lean();

      if (!vendor) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Vendor not found."
        );
      }

      const previousStatus = vendor.status;
      const allowedStatuses =
        ALLOWED_TRANSITIONS[previousStatus] || [];

      if (!allowedStatuses.includes(targetStatus)) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Vendor cannot transition from ${previousStatus} to ${targetStatus}.`
        );
      }

      const changedAt = new Date();

      // Atomic compare-and-set prevents conflicting concurrent transitions.
      const updatedVendor = await Vendor.findOneAndUpdate(
        {
          _id: vendorId,
          status: previousStatus,
        },
        {
          $set: {
            status: targetStatus,
          },
          $push: {
            statusHistory: {
              previousStatus,
              status: targetStatus,
              changedBy,
              reason: normalizedReason,
              changedAt,
            },
          },
        },
        {
          session,
          returnDocument: "after",
          runValidators: true,
          context: "query",
        }
      )
        .select("-payoutAccount")
        .lean();

      if (!updatedVendor) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "Vendor status was changed by another request. Refresh and try again."
        );
      }

      await synchronizeOwnerAccount({
        ownerId: vendor.ownerId,
        vendorId: vendor._id,
        targetStatus,
        session,
      });

      await auditService.recordAuditEvent({
        actorId: changedBy,
        action: `vendor.status.${targetStatus}`,
        entityType: "Vendor",
        entityId: vendor._id,
        before: { status: previousStatus },
        after: { status: targetStatus },
        reason: normalizedReason,
        session,
      });

      return updatedVendor;
    });
  } finally {
    await session.endSession();
  }

  void vendorNotificationService
    .notifyVendorStatusChange({
      vendorId,
      status: targetStatus,
      reason: normalizedReason,
    })
    .catch(() => {});

  return transitionedVendor;
};

const vendorLifecycleService = {
  transitionVendorStatus,
};

export default vendorLifecycleService;
