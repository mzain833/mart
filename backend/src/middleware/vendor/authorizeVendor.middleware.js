
import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const containsMismatchedVendorId = (
  value,
  authenticatedVendorId
) => {
  if (Array.isArray(value)) {
    return value.some((item) =>
      containsMismatchedVendorId(item, authenticatedVendorId)
    );
  }

  if (!value || typeof value !== "object") {
    return false;
  }

  return Object.entries(value).some(([key, nestedValue]) => {
    if (key === "vendorId") {
      return (
        typeof nestedValue !== "string" &&
        !mongoose.isValidObjectId(nestedValue)
      ) || String(nestedValue) !== authenticatedVendorId;
    }

    return containsMismatchedVendorId(
      nestedValue,
      authenticatedVendorId
    );
  });
};

const authorizeVendor = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "vendor") {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Vendor access is required."
      );
    }

    const vendorId = req.user.vendorId?.toString();

    if (!vendorId || !mongoose.isValidObjectId(vendorId)) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "No valid vendor account is associated with this user."
      );
    }

    const requestSources = [
      req.params,
      req.query,
      req.body,
    ];

    const hasMismatchedVendorId = requestSources.some(
      (source) =>
        containsMismatchedVendorId(source, vendorId)
    );

    if (hasMismatchedVendorId) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "The supplied vendorId does not match your account."
      );
    }

    const vendor = await Vendor.findOne({
      _id: vendorId,
      ownerId: req.user._id,
      status: "approved",
    }).select(
      "_id businessName slug ownerId status commissionRate"
    );

    if (!vendor) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Your vendor account is not approved or is unavailable."
      );
    }

    req.vendor = vendor;

    return next();
  } catch (error) {
    return next(error);
  }
};

export default authorizeVendor;
