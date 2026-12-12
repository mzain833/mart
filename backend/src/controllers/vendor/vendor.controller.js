import vendorService from "../../services/vendor/vendor.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const createVendorApplication = async (req, res, next) => {
  try {
    const vendor = await vendorService.createVendorApplication({
      userId: req.user._id,
      businessName: req.body.businessName,
    });

    return res.status(HTTP_STATUS.CREATED).json(
      new ApiResponse(
        HTTP_STATUS.CREATED,
        { vendor },
        "Vendor application submitted successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorController = {
  createVendorApplication,
};

export default vendorController;