import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const assertValidVendorId = (vendorId) => {
  if (!mongoose.isValidObjectId(vendorId)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid vendor ID."
    );
  }
};

const serializeVendor = (vendor) => ({
  ...vendor,
  commissionRate:
    vendor.commissionRate === null ||
    vendor.commissionRate === undefined
      ? null
      : Number(vendor.commissionRate.toString()),
});

const getVendorProfile = async (vendorId) => {
  assertValidVendorId(vendorId);

  const vendor = await Vendor.findById(vendorId)
    .select("-payoutAccount")
    .lean();

  if (!vendor) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor profile not found."
    );
  }

  return serializeVendor(vendor);
};

const updateVendorProfile = async (vendorId, values = {}) => {
  assertValidVendorId(vendorId);

  const updateValues = {};

  if (values.businessName !== undefined) {
    updateValues.businessName = values.businessName;
  }

  if (Object.keys(updateValues).length === 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "At least one editable field is required."
    );
  }

  const vendor = await Vendor.findByIdAndUpdate(
    vendorId,
    { $set: updateValues },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  )
    .select("-payoutAccount")
    .lean();

  if (!vendor) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor profile not found."
    );
  }

  return serializeVendor(vendor);
};

const vendorProfileService = {
  getVendorProfile,
  updateVendorProfile,
};

export default vendorProfileService;
