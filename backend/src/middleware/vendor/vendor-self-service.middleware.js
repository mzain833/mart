import features from "../../config/features.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

// The vendor self-service namespace is dormant until the marketplace rollout
// flag is enabled. Returning 404 keeps the capability undiscoverable while the
// flag is off, and avoids changing any existing route behaviour.
const requireVendorSelfService = (req, res, next) => {
  if (!features.vendorSelfService) {
    return next(
      new ApiError(
        HTTP_STATUS.NOT_FOUND,
        "Vendor self-service is not enabled."
      )
    );
  }

  return next();
};

export default requireVendorSelfService;
