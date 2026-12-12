import vendorProfileService from "../../services/vendor/vendor-profile.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getVendorProfile = async (req, res, next) => {
  try {
    const vendor = await vendorProfileService.getVendorProfile(
      req.vendor._id
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { vendor },
        "Vendor profile retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const updateVendorProfile = async (req, res, next) => {
  try {
    const vendor = await vendorProfileService.updateVendorProfile(
      req.vendor._id,
      req.body
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { vendor },
        "Vendor profile updated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorProfileController = {
  getVendorProfile,
  updateVendorProfile,
};

export default vendorProfileController;
