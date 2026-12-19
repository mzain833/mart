import refundService from "../../services/order/refund.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const createReturnRequest = async (req, res, next) => {
  try {
    const request = await refundService.createReturnRequest({
      orderId: req.params.orderId,
      orderItemId: req.params.itemId,
      userId: req.user._id,
      reason: req.body.reason,
    });

    return res.status(HTTP_STATUS.CREATED).json(
      new ApiResponse(
        HTTP_STATUS.CREATED,
        { request },
        "Return request submitted successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const cancelReturnRequest = async (req, res, next) => {
  try {
    const request = await refundService.cancelReturnRequest({
      returnId: req.params.returnId,
      userId: req.user._id,
    });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { request },
        "Return request cancelled successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const returnController = {
  cancelReturnRequest,
  createReturnRequest,
};

export default returnController;
