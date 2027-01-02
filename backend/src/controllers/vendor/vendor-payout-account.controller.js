import vendorPayoutAccountService from "../../services/vendor/vendor-payout-account.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getOwnPayoutAccount = async (req, res, next) => {
  try {
    const payoutAccount =
      await vendorPayoutAccountService.getVendorPayoutAccount(
        req.vendor._id
      );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { payoutAccount },
        "Payout account retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const upsertOwnPayoutAccount = async (req, res, next) => {
  try {
    const payoutAccount =
      await vendorPayoutAccountService.upsertVendorPayoutAccount({
        vendorId: req.vendor._id,
        actorId: req.user._id,
        method: req.body.method,
        accountTitle: req.body.accountTitle,
        providerName: req.body.providerName,
        accountNumber: req.body.accountNumber,
        requestId: req.id,
      });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { payoutAccount },
        "Payout account saved. It must be verified before payouts can be issued."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getAdminVendorPayoutAccount = async (req, res, next) => {
  try {
    const payoutAccount =
      await vendorPayoutAccountService.getVendorPayoutAccount(
        req.params.id
      );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { payoutAccount },
        "Vendor payout account retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const verifyAdminVendorPayoutAccount = async (req, res, next) => {
  try {
    const payoutAccount =
      await vendorPayoutAccountService.verifyVendorPayoutAccount({
        vendorId: req.params.id,
        actorId: req.user._id,
        status: req.body.status,
        reason: req.body.reason,
        requestId: req.id,
      });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { payoutAccount },
        `Vendor payout account marked as ${payoutAccount.verificationStatus}.`
      )
    );
  } catch (error) {
    return next(error);
  }
};

const revealAdminVendorPayoutAccount = async (req, res, next) => {
  try {
    const payoutAccount =
      await vendorPayoutAccountService.revealVendorPayoutAccount({
        vendorId: req.params.id,
        actorId: req.user._id,
        reason: req.body?.reason,
        requestId: req.id,
      });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { payoutAccount },
        "Vendor payout account details revealed."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorPayoutAccountController = {
  getAdminVendorPayoutAccount,
  getOwnPayoutAccount,
  revealAdminVendorPayoutAccount,
  upsertOwnPayoutAccount,
  verifyAdminVendorPayoutAccount,
};

export default vendorPayoutAccountController;
