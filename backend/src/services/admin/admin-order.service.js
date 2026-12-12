import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import Product from "../../models/product/Product.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;

const ORDER_STATUSES = Object.freeze([
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);

const PAYMENT_STATUSES = Object.freeze([
  "pending",
  "paid",
  "failed",
  "refunded",
]);

const SORT_OPTIONS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  total_asc: { total: 1, _id: 1 },
  total_desc: { total: -1, _id: -1 },
});

const STATUS_TRANSITIONS = Object.freeze({
  placed: ["confirmed"],
  confirmed: ["processing"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
});

const CANCELLABLE_STATUSES = Object.freeze([
  "placed",
  "confirmed",
  "processing",
]);

const throwBadRequest = (message) => {
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, message);
};

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const validateOrderId = (orderId) => {
  if (!mongoose.isValidObjectId(orderId)) {
    throwBadRequest("Invalid order ID.");
  }
};

const parseInteger = (value, field, min, max) => {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  const parsed = Number(value);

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

const parseDateFilter = (value, field, endOfDay = false) => {
  if (typeof value !== "string" || !value.trim()) {
    throwBadRequest(`${field} must be a valid date.`);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throwBadRequest(`${field} must be a valid date.`);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date.setUTCHours(
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0
    );
  }

  return date;
};

const normalizeListQuery = (query = {}) => {
  const allowedFields = new Set([
    "search",
    "status",
    "paymentStatus",
    "paymentMethod",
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

  if (status !== "all" && !ORDER_STATUSES.includes(status)) {
    throwBadRequest("Invalid order status filter.");
  }

  const paymentStatus = query.paymentStatus ?? "all";

  if (
    paymentStatus !== "all" &&
    !PAYMENT_STATUSES.includes(paymentStatus)
  ) {
    throwBadRequest("Invalid payment status filter.");
  }

  const paymentMethod = query.paymentMethod ?? "all";

  if (paymentMethod !== "all" && paymentMethod !== "cod") {
    throwBadRequest("Invalid payment method filter.");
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

  const from =
    query.from === undefined
      ? null
      : parseDateFilter(query.from, "From date");

  const to =
    query.to === undefined
      ? null
      : parseDateFilter(query.to, "To date", true);

  if (from && to && from > to) {
    throwBadRequest("From date cannot be later than to date.");
  }

  return {
    search,
    status,
    paymentStatus,
    paymentMethod,
    from,
    to,
    sort,
    page,
    limit,
  };
};

const getAdminOrders = async (query = {}) => {
  const {
    search,
    status,
    paymentStatus,
    paymentMethod,
    from,
    to,
    sort,
    page,
    limit,
  } = normalizeListQuery(query);

  const filter = {};

  if (status !== "all") {
    filter.status = status;
  }

  if (paymentStatus !== "all") {
    filter.paymentStatus = paymentStatus;
  }

  if (paymentMethod !== "all") {
    filter.paymentMethod = paymentMethod;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { orderNumber: regex },
      { "customer.fullName": regex },
      { "customer.email": regex },
      { "customer.phone": regex },
    ];
  }

  if (from || to) {
    filter.createdAt = {};

    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }

  const skip = (page - 1) * limit;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort(SORT_OPTIONS[sort])
      .skip(skip)
      .limit(limit)
      .lean(),

    Order.countDocuments(filter),
  ]);

  return {
    orders,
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

const getAdminOrderById = async (orderId) => {
  validateOrderId(orderId);

  const order = await Order.findById(orderId).lean();

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  return order;
};

/**
 * Synchronizes every historical/current OrderItem with its parent Order.
 * sourceLineKey convention: `${order._id}:${itemIndex}`
 */
const synchronizeOrderItems = async ({
  order,
  status,
  expectedPreviousStatus,
  changedBy,
  reason,
  changedAt,
  session,
}) => {
  const orderItems = await OrderItem.find({
    orderId: order._id,
  }).session(session);

  if (orderItems.length !== order.items.length) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Order items are inconsistent. Status update was aborted."
    );
  }

  const orderItemsBySourceKey = new Map();

  for (const orderItem of orderItems) {
    if (orderItemsBySourceKey.has(orderItem.sourceLineKey)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        "Duplicate order item source keys detected."
      );
    }

    orderItemsBySourceKey.set(
      orderItem.sourceLineKey,
      orderItem
    );
  }

  for (const [index, parentItem] of order.items.entries()) {
    const sourceLineKey = `${order._id}:${index}`;
    const orderItem = orderItemsBySourceKey.get(sourceLineKey);

    if (!orderItem) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Order item ${sourceLineKey} is missing.`
      );
    }

    if (orderItem.status !== expectedPreviousStatus) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Order item ${sourceLineKey} has an unexpected status.`
      );
    }

    if (
      String(orderItem.productId) !==
        String(parentItem.product.productId) ||
      orderItem.sku !== parentItem.product.sku ||
      orderItem.quantity !== parentItem.quantity
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Order item ${sourceLineKey} does not match its parent order line.`
      );
    }

    orderItem.status = status;

    orderItem.history.push({
      previousStatus: expectedPreviousStatus,
      status,
      changedBy,
      reason,
      changedAt,
    });

    if (status === "delivered") {
      orderItem.deliveredAt = changedAt;
    }

    await orderItem.save({ session });
  }
};

const updateAdminOrderStatus = async (
  orderId,
  status,
  note = "",
  adminId
) => {
  validateOrderId(orderId);

  if (!ORDER_STATUSES.includes(status) || status === "cancelled") {
    throwBadRequest("Invalid order status.");
  }

  if (!mongoose.isValidObjectId(adminId)) {
    throwBadRequest("Invalid admin identity.");
  }

  const normalizedNote = String(note || "").trim();

  if (normalizedNote.length > 500) {
    throwBadRequest("Status note cannot exceed 500 characters.");
  }

  const session = await mongoose.startSession();

  let updatedOrder;

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);

      if (!order) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order not found."
        );
      }

      const previousStatus = order.status;
      const allowedNextStatuses =
        STATUS_TRANSITIONS[previousStatus] || [];

      if (!allowedNextStatuses.includes(status)) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Order cannot move from ${previousStatus} to ${status}.`
        );
      }

      const changedAt = new Date();
      const reason =
        normalizedNote || `Order status updated to ${status}.`;

      order.status = status;

      order.statusHistory.push({
        status,
        previousStatus,
        changedBy: adminId,
        timestamp: changedAt,
        note: reason,
      });

      await order.save({ session });

      await synchronizeOrderItems({
        order,
        status,
        expectedPreviousStatus: previousStatus,
        changedBy: adminId,
        reason,
        changedAt,
        session,
      });

      updatedOrder = order;
    });
  } finally {
    await session.endSession();
  }

  return updatedOrder.toObject();
};

const cancelAdminOrder = async (orderId, reason, adminId) => {
  validateOrderId(orderId);

  if (!mongoose.isValidObjectId(adminId)) {
    throwBadRequest("Invalid admin identity.");
  }

  const normalizedReason = String(reason || "").trim();

  if (
    normalizedReason.length < 5 ||
    normalizedReason.length > 500
  ) {
    throwBadRequest(
      "Cancellation reason must contain 5 to 500 characters."
    );
  }

  const session = await mongoose.startSession();

  let cancelledOrder;

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);

      if (!order) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order not found."
        );
      }

      const previousStatus = order.status;

      if (!CANCELLABLE_STATUSES.includes(previousStatus)) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This order is no longer eligible for cancellation."
        );
      }

      for (const item of order.items) {
        const stockUpdate = await Product.updateOne(
          { _id: item.product.productId },
          { $inc: { stock: item.quantity } },
          { session }
        );

        if (stockUpdate.matchedCount !== 1) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Unable to restore inventory for ${item.product.name}.`
          );
        }
      }

      const changedAt = new Date();

      order.status = "cancelled";
      order.cancellationReason = normalizedReason;

      order.statusHistory.push({
        status: "cancelled",
        previousStatus,
        changedBy: adminId,
        timestamp: changedAt,
        note: normalizedReason,
      });

      await order.save({ session });

      await synchronizeOrderItems({
        order,
        status: "cancelled",
        expectedPreviousStatus: previousStatus,
        changedBy: adminId,
        reason: normalizedReason,
        changedAt,
        session,
      });

      cancelledOrder = order;
    });
  } finally {
    await session.endSession();
  }

  return cancelledOrder.toObject();
};

const adminOrderService = {
  getAdminOrders,
  getAdminOrderById,
  updateAdminOrderStatus,
  cancelAdminOrder,
};

export default adminOrderService;