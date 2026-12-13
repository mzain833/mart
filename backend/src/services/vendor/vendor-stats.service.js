import mongoose from "mongoose";

import OrderItem from "../../models/order/OrderItem.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { parseOptionalDateRange } from "../../utils/dateRange.js";
import { roundMoney } from "../order/order-fulfillment.service.js";

const normalizeVendorStatsQuery = (query = {}) => {
  const allowedFields = new Set(["from", "to"]);

  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Unsupported query parameter: ${field}.`
      );
    }
  }

  return parseOptionalDateRange({
    from: query.from,
    to: query.to,
  });
};

const getVendorStats = async (vendorId, query = {}) => {
  if (!mongoose.isValidObjectId(vendorId)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid vendor ID."
    );
  }

  const { from, to } = normalizeVendorStatsQuery(query);
  const match = {
    vendorId: new mongoose.Types.ObjectId(vendorId),
  };

  if (from || to) {
    match.createdAt = {};

    if (from) match.createdAt.$gte = from;
    if (to) match.createdAt.$lte = to;
  }

  const [totals] = await OrderItem.aggregate([
    { $match: match },
    {
      $addFields: {
        lineTotal: {
          $subtract: [
            { $multiply: ["$unitPrice", "$quantity"] },
            { $ifNull: ["$discount", 0] },
          ],
        },
        rate: { $toDouble: "$commissionRate" },
      },
    },
    {
      $group: {
        _id: null,
        orderIds: { $addToSet: "$orderId" },
        totalItems: { $sum: 1 },
        totalQuantity: { $sum: "$quantity" },
        activeItems: {
          $sum: {
            $cond: [{ $ne: ["$status", "cancelled"] }, 1, 0],
          },
        },
        activeQuantity: {
          $sum: {
            $cond: [
              { $ne: ["$status", "cancelled"] },
              "$quantity",
              0,
            ],
          },
        },
        gross: {
          $sum: {
            $cond: [
              { $ne: ["$status", "cancelled"] },
              "$lineTotal",
              0,
            ],
          },
        },
        commission: {
          $sum: {
            $cond: [
              { $ne: ["$status", "cancelled"] },
              { $multiply: ["$lineTotal", "$rate"] },
              0,
            ],
          },
        },
        cancelledItems: {
          $sum: {
            $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0],
          },
        },
        cancelledValue: {
          $sum: {
            $cond: [
              { $eq: ["$status", "cancelled"] },
              "$lineTotal",
              0,
            ],
          },
        },
        deliveredItems: {
          $sum: {
            $cond: [{ $eq: ["$status", "delivered"] }, 1, 0],
          },
        },
        deliveredValue: {
          $sum: {
            $cond: [
              { $eq: ["$status", "delivered"] },
              "$lineTotal",
              0,
            ],
          },
        },
        deliveredCommission: {
          $sum: {
            $cond: [
              { $eq: ["$status", "delivered"] },
              { $multiply: ["$lineTotal", "$rate"] },
              0,
            ],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        orderCount: { $size: "$orderIds" },
        totalItems: 1,
        totalQuantity: 1,
        activeItems: 1,
        activeQuantity: 1,
        gross: 1,
        commission: 1,
        cancelledItems: 1,
        cancelledValue: 1,
        deliveredItems: 1,
        deliveredValue: 1,
        deliveredCommission: 1,
      },
    },
  ]);

  const statusBreakdown = await OrderItem.aggregate([
    { $match: match },
    {
      $addFields: {
        lineTotal: {
          $subtract: [
            { $multiply: ["$unitPrice", "$quantity"] },
            { $ifNull: ["$discount", 0] },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
        quantity: { $sum: "$quantity" },
        value: { $sum: "$lineTotal" },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const gross = roundMoney(totals?.gross || 0);
  const commission = roundMoney(totals?.commission || 0);
  const deliveredValue = roundMoney(totals?.deliveredValue || 0);
  const deliveredCommission = roundMoney(
    totals?.deliveredCommission || 0
  );

  return {
    range: {
      from,
      to,
    },
    totals: {
      orders: totals?.orderCount || 0,
      items: totals?.totalItems || 0,
      quantity: totals?.totalQuantity || 0,
      activeItems: totals?.activeItems || 0,
      activeQuantity: totals?.activeQuantity || 0,
      gross,
      commission,
      net: roundMoney(gross - commission),
      cancelled: {
        items: totals?.cancelledItems || 0,
        value: roundMoney(totals?.cancelledValue || 0),
      },
      delivered: {
        items: totals?.deliveredItems || 0,
        value: deliveredValue,
        commission: deliveredCommission,
        net: roundMoney(deliveredValue - deliveredCommission),
      },
    },
    statusBreakdown: statusBreakdown.map((entry) => ({
      status: entry._id,
      count: entry.count,
      quantity: entry.quantity,
      value: roundMoney(entry.value),
    })),
  };
};

const vendorStatsService = {
  getVendorStats,
};

export default vendorStatsService;
