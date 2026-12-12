import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

// The legacy vendor owns every product and order that existed before the
// marketplace migration. It is configured through LEGACY_VENDOR_ID so the
// same identifier is shared by the migration scripts and runtime services.
const getConfiguredLegacyVendorId = () => {
  const configuredId = process.env.LEGACY_VENDOR_ID?.trim();

  if (!configuredId) {
    return null;
  }

  if (!mongoose.isValidObjectId(configuredId)) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "LEGACY_VENDOR_ID is not a valid vendor identifier."
    );
  }

  return configuredId;
};

const getLegacyVendor = async ({ session } = {}) => {
  const legacyVendorId = getConfiguredLegacyVendorId();

  if (!legacyVendorId) {
    return null;
  }

  const query = Vendor.findOne({
    _id: legacyVendorId,
    status: "approved",
  }).select("_id businessName slug status commissionRate");

  if (session) {
    query.session(session);
  }

  const legacyVendor = await query.lean();

  if (!legacyVendor) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "The configured legacy vendor is missing or is not approved."
    );
  }

  return legacyVendor;
};

const legacyVendorService = {
  getConfiguredLegacyVendorId,
  getLegacyVendor,
};

export default legacyVendorService;
