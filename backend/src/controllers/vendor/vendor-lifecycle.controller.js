
import vendorLifecycleService from "../../services/vendor/vendor-lifecycle.service.js";
import vendorStatusTransitionSchema from "../../validators/vendor/vendor-lifecycle.validator.js";

import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const updateVendorStatus = async (req, res, next) => {
  try {
    const validation = vendorStatusTransitionSchema.safeParse(req.body);

    if (!validation.success) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Invalid vendor status transition request.",
        validation.error.issues
      );
    }

    const vendor = await vendorLifecycleService.transitionVendorStatus({
      vendorId: req.params.id,
      targetStatus: validation.data.status,
      changedBy: req.user._id,
      reason: validation.data.reason,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { vendor },
        "Vendor status updated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorLifecycleController = {
  updateVendorStatus,
};

export default vendorLifecycleController;
