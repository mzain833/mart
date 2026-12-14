import vendorLedgerService from "../../services/vendor/vendor-ledger.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getVendorLedger = async (req, res, next) => {
  try {
    const result = await vendorLedgerService.getVendorLedger(
      req.vendor._id,
      req.query
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendor ledger retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorLedgerController = {
  getVendorLedger,
};

export default vendorLedgerController;
