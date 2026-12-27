import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { ORDER_ITEM_STATUSES } from "../../utils/orderStatus.js";
import { parseOptionalDateRange } from "../../utils/dateRange.js";
import {
  applyOrderItemStatus,
  recalculateParentOrder,
  serializeOrderItem,
  summarizeOrderItems,
} from "../order/order-fulfillment.service.js";
import refundService from "../order/refund.service.js";
import customerNotificationService from "../notification/customer-notification.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;

const SORT_OPTIONS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
});

const throwBadRequest = (message) => {
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, message);
};

const assertObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    throwBadRequest(`Invalid ${label}.`);
  }
};

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseInteger = (value, field, min, max) => {
  const normalizedValue = String(value);

  if (!/^\d+$/.test(normalizedValue)) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  const parsed = Number(normalizedValue);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < min ||
    parsed > max
  ) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  return parsed;
};

const normalizeVendorOrderQuery = (query = {}) => {
  const allowedFields = new Set([
    "status",
    "search",
    "from",
    "to",
    "sort",
    "page",
    "limit",
  ]);

  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throwBadRequest(`Unsupported query parameter: ${field}.`);
    }
  }

  if (
    query.search !== undefined &&
    typeof query.search !== "string"
  ) {
    throwBadRequest("Search must be a valid string.");
  }

  const search = query.search?.trim();

  if (search && search.length > MAX_SEARCH_LENGTH) {
    throwBadRequest("Search query is too long.");
  }

  const status = query.status ?? "all";

  if (status !== "all" && !ORDER_ITEM_STATUSES.includes(status)) {
    throwBadRequest("Invalid order item status filter.");
  }

  const sort = query.sort ?? "newest";

  if (
    typeof sort !== "string" ||
    !Object.hasOwn(SORT_OPTIONS, sort)
  ) {
    throwBadRequest("Invalid order sorting option.");
  }

  const page =
    query.page === undefined
      ? DEFAULT_PAGE
      : parseInteger(query.page, "Page", 1, 1000000);

  const limit =
    query.limit === undefined
      ? DEFAULT_LIMIT
      : parseInteger(query.limit, "Limit", 1, MAX_LIMIT);

  const { from, to } = parseOptionalDateRange({
    from: query.from,
    to: query.to,
  });

  return {
    status,
    search,
    from,
    to,
    sort,
    page,
    limit,
  };
};

const serializeVendorOrder = (order, orderItems) => {
  const items = orderItems.map((orderItem) =>
    serializeOrderItem(orderItem)
  );
  const summary = summarizeOrderItems(orderItems);

  return {
    _id: order._id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    customer: {
      fullName: order.customer?.fullName || "",
      email: order.customer?.email || "",
      phone: order.customer?.phone || "",
      addressLine1: order.customer?.addressLine1 || "",
      addressLine2: order.customer?.addressLine2 || "",
      city: order.customer?.city || "",
      province: order.customer?.province || "",
      area: order.customer?.area || "",
      postalCode: order.customer?.postalCode || "",
    },
    shipping: {
      zoneName: order.shipping?.zoneName || "",
      city: order.shipping?.city || "",
      province: order.shipping?.province || "",
      area: order.shipping?.area || "",
    },
    items,
    itemSummary: summary,
    totals: {
      subtotal: summary.subtotal,
      commission: summary.commission,
      net: summary.net,
      cancelledSubtotal: summary.cancelledSubtotal,
      itemCount: summary.itemCount,
    },
  };
};

const groupItemsByOrderId = (orderItems) => {
  const groupedItems = new Map();

  for (const orderItem of orderItems) {
    const key = orderItem.orderId.toString();

    if (!groupedItems.has(key)) {
      groupedItems.set(key, []);
    }

    groupedItems.get(key).push(orderItem);
  }

  return groupedItems;
};

const getVendorOrders = async (vendorId, query = {}) => {
  assertObjectId(vendorId, "vendor ID");

  const {
    status,
    search,
    from,
    to,
    sort,
    page,
    limit,
  } = normalizeVendorOrderQuery(query);

  const itemFilter = { vendorId };

  if (status !== "all") {
    itemFilter.status = status;
  }

  const vendorOrderIds = await OrderItem.distinct(
    "orderId",
    itemFilter
  );

  const orderFilter = {
    _id: { $in: vendorOrderIds },
  };

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    orderFilter.$or = [
      { orderNumber: regex },
      { "customer.fullName": regex },
      { "customer.email": regex },
      { "customer.phone": regex },
    ];
  }

  if (from || to) {
    orderFilter.createdAt = {};

    if (from) orderFilter.createdAt.$gte = from;
    if (to) orderFilter.createdAt.$lte = to;
  }

  const skip = (page - 1) * limit;

  const [orders, total] = await Promise.all([
    Order.find(orderFilter)
      .sort(SORT_OPTIONS[sort])
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(orderFilter),
  ]);

  const orderIds = orders.map((order) => order._id);

  const orderItems =
    orderIds.length === 0
      ? []
      : await OrderItem.find({
          vendorId,
          orderId: { $in: orderIds },
        })
          .sort({ createdAt: 1, _id: 1 })
          .lean();

  const itemsByOrderId = groupItemsByOrderId(orderItems);

  return {
    orders: orders.map((order) =>
      serializeVendorOrder(
        order,
        itemsByOrderId.get(order._id.toString()) || []
      )
    ),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

const getVendorOrderById = async (vendorId, orderId) => {
  assertObjectId(vendorId, "vendor ID");
  assertObjectId(orderId, "order ID");

  const orderItems = await OrderItem.find({
    vendorId,
    orderId,
  })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  if (orderItems.length === 0) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Order not found."
    );
  }

  const order = await Order.findById(orderId).lean();

  if (!order) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Order not found."
    );
  }

  return {
    order: serializeVendorOrder(order, orderItems),
    itemSummary: summarizeOrderItems(orderItems),
    returns: await refundService.getReturnsForOrder(order._id, {
      vendorId,
    }),
  };
};

const updateVendorOrderItemStatus = async ({
  vendorId,
  userId,
  orderId,
  itemId,
  status,
  reason = "",
}) => {
  assertObjectId(vendorId, "vendor ID");
  assertObjectId(userId, "user ID");
  assertObjectId(orderId, "order ID");
  assertObjectId(itemId, "order item ID");

  if (
    ![
      "confirmed",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
    ].includes(status)
  ) {
    throwBadRequest("Invalid order item status.");
  }

  const normalizedReason = String(reason || "").trim();

  if (
    status === "cancelled" &&
    (normalizedReason.length < 5 ||
      normalizedReason.length > 500)
  ) {
    throwBadRequest(
      "Cancellation reason must contain 5 to 500 characters."
    );
  }

  if (normalizedReason.length > 500) {
    throwBadRequest("Status note cannot exceed 500 characters.");
  }

  const session = await mongoose.startSession();

  let result;
  let transitionedItem;

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);

      if (!order) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order not found."
        );
      }

      const orderItem = await OrderItem.findOne({
        _id: itemId,
        orderId: order._id,
        vendorId,
      }).session(session);

      if (!orderItem) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order item not found."
        );
      }

      const updatedItem = await applyOrderItemStatus({
        orderId: order._id,
        orderItem,
        nextStatus: status,
        changedBy: userId,
        reason:
          normalizedReason ||
          `Order item status updated to ${status}.`,
        session,
        vendorId,
      });

      const updatedOrder = await recalculateParentOrder({
        orderId: order._id,
        changedBy: userId,
        reason:
          normalizedReason ||
          `Order item status updated to ${status}.`,
        session,
      });

      const vendorItems = await OrderItem.find({
        vendorId,
        orderId: order._id,
      })
        .sort({ createdAt: 1, _id: 1 })
        .session(session);

      result = {
        order: serializeVendorOrder(updatedOrder, vendorItems),
        item: serializeOrderItem(updatedItem),
        itemSummary: summarizeOrderItems(vendorItems),
      };
      transitionedItem = updatedItem;
    });
  } finally {
    await session.endSession();
  }

  if (transitionedItem) {
    if (status === "shipped") {
      void customerNotificationService
        .notifyOrderItemsShipped({
          orderId: result.order._id,
          items: [transitionedItem],
        })
        .catch(() => {});
    } else if (status === "delivered") {
      void customerNotificationService
        .notifyOrderItemsDelivered({
          orderId: result.order._id,
          items: [transitionedItem],
        })
        .catch(() => {});
    } else if (status === "cancelled") {
      void customerNotificationService
        .notifyOrderCancelled({
          orderId: result.order._id,
          items: [transitionedItem],
          reason: normalizedReason,
          wholeOrder: result.order.status === "cancelled",
        })
        .catch(() => {});
    }
  }

  return result;
};

const vendorOrderService = {
  getVendorOrders,
  getVendorOrderById,
  updateVendorOrderItemStatus,
};

export { serializeVendorOrder };
export default vendorOrderService;
