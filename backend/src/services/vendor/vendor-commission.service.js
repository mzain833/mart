import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import auditService from "../../services/audit/audit.service.js";

const serializeVendor = (vendor) => ({
  ...vendor,
  commissionRate:
    vendor.commissionRate === null ||
    vendor.commissionRate === undefined
      ? null
      : Number(vendor.commissionRate.toString()),
});

const readRateOrNull = (value) =>
  value === null || value === undefined
    ? null
    : Number(value.toString());

/**
 * Changes a vendor's commission rate. Existing order items keep their rate
 * snapshot, so historical commission never changes when the rate is updated.
 */
const updateVendorCommission = async ({
  vendorId,
  commissionRate,
  changedBy,
  reason = "",
  requestId = "",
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
      "Invalid admin identity."
    );
  }

  if (
    commissionRate !== null &&
    (typeof commissionRate !== "number" ||
      !Number.isFinite(commissionRate) ||
      commissionRate < 0 ||
      commissionRate > 1)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Commission rate must be between 0 and 1."
    );
  }

  const normalizedReason = String(reason || "").trim();

  if (normalizedReason.length > 1000) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Commission reason cannot exceed 1000 characters."
    );
  }

  const vendor = await Vendor.findById(vendorId)
    .select("-payoutAccount")
    .lean();

  if (!vendor) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  const previousRate = readRateOrNull(vendor.commissionRate);

  if (previousRate === commissionRate) {
    return {
      vendor: serializeVendor(vendor),
      changed: false,
    };
  }

  const updatedVendor = await Vendor.findByIdAndUpdate(
    vendorId,
    {
      $set: {
        commissionRate:
          commissionRate === null
            ? null
            : mongoose.Types.Decimal128.fromString(
                commissionRate.toString()
              ),
      },
      $push: {
        commissionHistory: {
          previousRate,
          rate: commissionRate,
          changedBy,
          reason: normalizedReason,
          changedAt: new Date(),
        },
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  )
    .select("-payoutAccount")
    .lean();

  // Commission history is immutable on the vendor document; the audit record
  // is appended separately and must not fail the rate change if it errors.
  void auditService
    .recordAuditEvent({
      actorId: changedBy,
      action: "vendor.commission.updated",
      entityType: "Vendor",
      entityId: vendorId,
      before: { commissionRate: previousRate },
      after: { commissionRate },
      reason: normalizedReason,
      requestId,
    })
    .catch(() => {});

  return {
    vendor: serializeVendor(updatedVendor),
    changed: true,
  };
};

const vendorCommissionService = {
  updateVendorCommission,
};

export default vendorCommissionService;
