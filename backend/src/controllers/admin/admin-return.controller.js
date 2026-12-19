import refundService from "../../services/order/refund.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getReturns = async (req, res, next) => {
  try {
    const result = await refundService.listReturns(req.query);

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Return requests retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getReturnById = async (req, res, next) => {
  try {
    const request = await refundService.getReturnById(
      req.params.returnId
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { request },
        "Return request retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const approveReturn = async (req, res, next) => {
  try {
    const result = await refundService.approveReturn({
      returnId: req.params.returnId,
      adminId: req.user._id,
      note: req.body.note,
      restock: req.body.restock,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Return approved and refund recorded successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const rejectReturn = async (req, res, next) => {
  try {
    const result = await refundService.rejectReturn({
      returnId: req.params.returnId,
      adminId: req.user._id,
      reason: req.body.reason,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Return request rejected."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const refundOrderItem = async (req, res, next) => {
  try {
    const result = await refundService.refundOrderItemDirect({
      orderId: req.params.orderId,
      orderItemId: req.params.itemId,
      adminId: req.user._id,
      reason: req.body.reason,
      restock: req.body.restock,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Item refunded successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const adminReturnController = {
  approveReturn,
  getReturnById,
  getReturns,
  refundOrderItem,
  rejectReturn,
};

export default adminReturnController;
