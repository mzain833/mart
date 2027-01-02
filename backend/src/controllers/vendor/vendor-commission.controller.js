import vendorCommissionService from "../../services/vendor/vendor-commission.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const updateVendorCommission = async (req, res, next) => {
  try {
    const result =
      await vendorCommissionService.updateVendorCommission({
        vendorId: req.params.id,
        commissionRate: req.body.commissionRate,
        changedBy: req.user._id,
        reason: req.body.reason,
        requestId: req.id,
      });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { vendor: result.vendor },
        result.changed
          ? "Vendor commission updated successfully."
          : "Vendor commission is unchanged."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorCommissionController = {
  updateVendorCommission,
};

export default vendorCommissionController;
