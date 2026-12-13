import vendorStatsService from "../../services/vendor/vendor-stats.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getVendorStats = async (req, res, next) => {
  try {
    const stats = await vendorStatsService.getVendorStats(
      req.vendor._id,
      req.query
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { stats },
        "Vendor statistics retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorStatsController = {
  getVendorStats,
};

export default vendorStatsController;
