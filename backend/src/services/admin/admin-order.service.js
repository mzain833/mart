import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import {
  CANCELLABLE_ORDER_ITEM_STATUSES,
  ORDER_STATUSES,
} from "../../utils/orderStatus.js";
import {
  applyOrderItemStatus,
  assertOrderItemsComplete,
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

const PAYMENT_STATUSES = Object.freeze([
  "pending",
  "paid",
  "failed",
  "partially_refunded",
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

  const [order, orderItems, returns] = await Promise.all([
    Order.findById(orderId).lean(),
    OrderItem.find({ orderId }).sort({ createdAt: 1, _id: 1 }).lean(),
    refundService.getReturnsForOrder(orderId),
  ]);

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  return {
    order,
    items: orderItems.map((orderItem) =>
      serializeOrderItem(orderItem)
    ),
    itemSummary: summarizeOrderItems(orderItems),
    returns,
  };
};

const updateAdminOrderStatus = async (
  orderId,
  status,
  note = "",
  adminId
) => {
  validateOrderId(orderId);

  if (
    !ORDER_STATUSES.includes(status) ||
    status === "cancelled" ||
    status === "partially_delivered"
  ) {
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
  let updatedItems = [];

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

      const orderItems = await OrderItem.find({
        orderId: order._id,
      }).session(session);

      assertOrderItemsComplete(order, orderItems);

      // The parent status is the minimum active item stage, so only items
      // sitting at that stage move forward. Items already ahead keep their
      // fulfilled state.
      const itemsToAdvance = orderItems.filter(
        (orderItem) => orderItem.status === previousStatus
      );

      if (itemsToAdvance.length === 0) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "Order items are inconsistent. Status update was aborted."
        );
      }

      const reason =
        normalizedNote || `Order status updated to ${status}.`;

      const transitionedItems = [];

      for (const orderItem of itemsToAdvance) {
        const updatedItem = await applyOrderItemStatus({
          orderId: order._id,
          orderItem,
          nextStatus: status,
          changedBy: adminId,
          reason,
          session,
        });

        transitionedItems.push(updatedItem);
      }

      updatedOrder = await recalculateParentOrder({
        orderId: order._id,
        changedBy: adminId,
        reason,
        session,
      });
      updatedItems = transitionedItems;
    });
  } finally {
    await session.endSession();
  }

  if (status === "shipped") {
    void customerNotificationService
      .notifyOrderItemsShipped({
        orderId: updatedOrder._id,
        items: updatedItems,
      })
      .catch(() => {});
  } else if (status === "delivered") {
    void customerNotificationService
      .notifyOrderItemsDelivered({
        orderId: updatedOrder._id,
        items: updatedItems,
      })
      .catch(() => {});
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
  let cancelledItems = [];

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);

      if (!order) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order not found."
        );
      }

      if (!CANCELLABLE_STATUSES.includes(order.status)) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This order is no longer eligible for cancellation."
        );
      }

      const orderItems = await OrderItem.find({
        orderId: order._id,
      }).session(session);

      assertOrderItemsComplete(order, orderItems);

      const activeItems = orderItems.filter(
        (orderItem) => orderItem.status !== "cancelled"
      );

      if (activeItems.length === 0) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This order is no longer eligible for cancellation."
        );
      }

      if (
        activeItems.some(
          (orderItem) =>
            !CANCELLABLE_ORDER_ITEM_STATUSES.includes(
              orderItem.status
            )
        )
      ) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This order contains items that can no longer be cancelled."
        );
      }

      const cancelledItemsForUpdate = [];

      for (const orderItem of activeItems) {
        const cancelledItem = await applyOrderItemStatus({
          orderId: order._id,
          orderItem,
          nextStatus: "cancelled",
          changedBy: adminId,
          reason: normalizedReason,
          session,
        });

        cancelledItemsForUpdate.push(cancelledItem);
      }

      cancelledOrder = await recalculateParentOrder({
        orderId: order._id,
        changedBy: adminId,
        reason: normalizedReason,
        session,
      });
      cancelledItems = cancelledItemsForUpdate;
    });
  } finally {
    await session.endSession();
  }

  void customerNotificationService
    .notifyOrderCancelled({
      orderId: cancelledOrder._id,
      items: cancelledItems,
      reason: normalizedReason,
      wholeOrder: true,
    })
    .catch(() => {});

  return cancelledOrder.toObject();
};

const updateAdminOrderItemStatus = async ({
  orderId,
  itemId,
  status,
  reason = "",
  adminId,
}) => {
  validateOrderId(orderId);

  if (!mongoose.isValidObjectId(itemId)) {
    throwBadRequest("Invalid order item ID.");
  }

  if (!mongoose.isValidObjectId(adminId)) {
    throwBadRequest("Invalid admin identity.");
  }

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
        changedBy: adminId,
        reason:
          normalizedReason ||
          `Order item status updated to ${status}.`,
        session,
      });

      const updatedOrder = await recalculateParentOrder({
        orderId: order._id,
        changedBy: adminId,
        reason:
          normalizedReason ||
          `Order item status updated to ${status}.`,
        session,
      });

      const updatedItems = await OrderItem.find({
        orderId: order._id,
      })
        .sort({ createdAt: 1, _id: 1 })
        .session(session);

      result = {
        order: updatedOrder.toObject(),
        items: updatedItems.map((updatedItem) =>
          serializeOrderItem(updatedItem)
        ),
        itemSummary: summarizeOrderItems(updatedItems),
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
          reason: normalizedReason || "Cancelled by NexaMart.",
          wholeOrder: result.order.status === "cancelled",
        })
        .catch(() => {});
    }
  }

  return result;
};

const adminOrderService = {
  getAdminOrders,
  getAdminOrderById,
  updateAdminOrderStatus,
  cancelAdminOrder,
  updateAdminOrderItemStatus,
};

export default adminOrderService;