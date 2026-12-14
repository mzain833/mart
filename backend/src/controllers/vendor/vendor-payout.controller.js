import vendorPayoutService from "../../services/vendor/vendor-payout.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getVendorPayouts = async (req, res, next) => {
  try {
    const result = await vendorPayoutService.getVendorPayouts(
      req.vendor._id,
      req.query
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendor payouts retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorPayoutController = {
  getVendorPayouts,
};

export default vendorPayoutController;
