import adminVendorService from "../../services/admin/admin-vendor.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getAdminVendors = async (req, res, next) => {
  try {
    const result = await adminVendorService.getAdminVendors(req.query);

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendors retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getAdminVendorById = async (req, res, next) => {
  try {
    const result = await adminVendorService.getAdminVendorById(
      req.params.id
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendor retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getAdminVendorLedger = async (req, res, next) => {
  try {
    const result = await adminVendorService.getAdminVendorLedger(
      req.params.id,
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

const recordAdminVendorPayout = async (req, res, next) => {
  try {
    const result = await adminVendorService.recordAdminVendorPayout({
      vendorId: req.params.id,
      amount: req.body.amount,
      method: req.body.method,
      externalReference: req.body.externalReference,
      note: req.body.note,
      idempotencyKey: req.get("Idempotency-Key"),
      recordedBy: req.user._id,
      requestId: req.id,
    });

    return res.status(
      result.replayed ? HTTP_STATUS.OK : HTTP_STATUS.CREATED
    ).json(
      new ApiResponse(
        result.replayed ? HTTP_STATUS.OK : HTTP_STATUS.CREATED,
        {
          payout: result.payout,
          balances: result.balances,
          replayed: result.replayed,
        },
        result.replayed
          ? "Original payout returned successfully."
          : "Payout recorded successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getAdminPayouts = async (req, res, next) => {
  try {
    const result = await adminVendorService.getAdminPayouts(req.query);

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Payouts retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const adminVendorsController = {
  getAdminVendors,
  getAdminVendorById,
  getAdminVendorLedger,
  recordAdminVendorPayout,
  getAdminPayouts,
};

export default adminVendorsController;
