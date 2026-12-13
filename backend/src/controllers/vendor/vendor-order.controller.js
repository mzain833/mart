import vendorOrderService from "../../services/vendor/vendor-order.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getVendorOrders = async (req, res, next) => {
  try {
    const result = await vendorOrderService.getVendorOrders(
      req.vendor._id,
      req.query
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendor orders retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getVendorOrderById = async (req, res, next) => {
  try {
    const result = await vendorOrderService.getVendorOrderById(
      req.vendor._id,
      req.params.orderId
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendor order retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const updateVendorOrderItemStatus = async (req, res, next) => {
  try {
    const result =
      await vendorOrderService.updateVendorOrderItemStatus({
        vendorId: req.vendor._id,
        userId: req.user._id,
        orderId: req.params.orderId,
        itemId: req.params.itemId,
        status: req.body.status,
        reason: req.body.reason,
      });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Order item status updated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorOrderController = {
  getVendorOrders,
  getVendorOrderById,
  updateVendorOrderItemStatus,
};

export default vendorOrderController;
