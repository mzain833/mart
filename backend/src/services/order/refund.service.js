import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import ReturnRequest, {
  RETURN_REQUEST_STATUSES,
} from "../../models/order/ReturnRequest.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { roundMoney } from "../../utils/money.js";
import {
  getOrderItemLineTotal,
} from "../../utils/orderStatus.js";
import settlement from "../../config/settlement.js";
import {
  restoreOrderItemStock,
  serializeOrderItem,
} from "./order-fulfillment.service.js";
import vendorLedgerService from "../vendor/vendor-ledger.service.js";
import auditService from "../audit/audit.service.js";
import customerNotificationService from "../notification/customer-notification.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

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

const normalizeReason = (reason, label = "Reason") => {
  const normalized = String(reason || "").trim();

  if (normalized.length < 5 || normalized.length > 500) {
    throwBadRequest(
      `${label} must contain 5 to 500 characters.`
    );
  }

  return normalized;
};

const getActiveKey = (orderItemId) =>
  `${String(orderItemId)}:active`;

const isDuplicateKeyError = (error) =>
  Boolean(error) && error.code === 11000;

/**
 * Returns the order line snapshot that corresponds to an OrderItem. The
 * sourceLineKey format is `<orderId>:<index>` so it maps straight back to the
 * embedded parent items array.
 */
const getOrderLineSnapshot = (order, orderItem) => {
  const sourceLineKey = String(orderItem?.sourceLineKey || "");
  const separatorIndex = sourceLineKey.lastIndexOf(":");
  const index = Number(sourceLineKey.slice(separatorIndex + 1));

  if (!Number.isInteger(index) || index < 0) return null;

  return order?.items?.[index] || null;
};

const getItemLineTotal = (orderItem) =>
  getOrderItemLineTotal({
    unitPrice: orderItem.unitPrice,
    quantity: orderItem.quantity,
    discount: orderItem.discount,
  });

const getRemainingRefundable = (orderItem) =>
  roundMoney(
    getItemLineTotal(orderItem) -
      roundMoney(orderItem.refundedAmount || 0)
  );

const getReturnWindowEndsAt = (orderItem) => {
  if (!orderItem?.deliveredAt) return null;

  return new Date(
    new Date(orderItem.deliveredAt).getTime() +
      settlement.returnWindowDays * DAY_IN_MS
  );
};

const isReturnWindowOpen = (orderItem, now = new Date()) => {
  const endsAt = getReturnWindowEndsAt(orderItem);

  if (!endsAt) return false;

  return now.getTime() <= endsAt.getTime();
};

const serializeReturnRequest = (request) => {
  const plain = request?.toObject
    ? request.toObject()
    : { ...request };

  return {
    _id: plain._id,
    orderId: plain.orderId,
    orderItemId: plain.orderItemId,
    vendorId: plain.vendorId,
    userId: plain.userId,
    orderNumber: plain.orderNumber,
    product: {
      name: plain.productName,
      sku: plain.sku,
      image: plain.image || "",
    },
    quantity: plain.quantity,
    amount: roundMoney(plain.amount),
    reason: plain.reason,
    status: plain.status,
    source: plain.source,
    restock: Boolean(plain.restock),
    decisionNote: plain.decisionNote || "",
    decidedAt: plain.decidedAt || null,
    refundAmount: roundMoney(plain.refundAmount || 0),
    refundedAt: plain.refundedAt || null,
    ledgerEntryId: plain.ledgerEntryId || null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
};

const normalizeReturnListQuery = (query = {}) => {
  const allowedFields = new Set([
    "status",
    "search",
    "from",
    "to",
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

  if (
    status !== "all" &&
    !RETURN_REQUEST_STATUSES.includes(status)
  ) {
    throwBadRequest("Invalid return status filter.");
  }

  const page =
    query.page === undefined
      ? DEFAULT_PAGE
      : parseInteger(query.page, "Page", 1, 1000000);

  const limit =
    query.limit === undefined
      ? DEFAULT_LIMIT
      : parseInteger(query.limit, "Limit", 1, MAX_LIMIT);

  const parseDate = (value, field, endOfDay) => {
    if (value === undefined) return null;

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

  const from = parseDate(query.from, "From date", false);
  const to = parseDate(query.to, "To date", true);

  if (from && to && from > to) {
    throwBadRequest("From date cannot be later than to date.");
  }

  return { status, search, from, to, page, limit };
};

const listReturns = async (query = {}) => {
  const { status, search, from, to, page, limit } =
    normalizeReturnListQuery(query);

  const filter = {};

  if (status !== "all") {
    filter.status = status;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { orderNumber: regex },
      { productName: regex },
      { sku: regex },
    ];
  }

  if (from || to) {
    filter.createdAt = {};

    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }

  const skip = (page - 1) * limit;

  const [returns, total] = await Promise.all([
    ReturnRequest.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ReturnRequest.countDocuments(filter),
  ]);

  return {
    returns: returns.map(serializeReturnRequest),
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

const getReturnById = async (returnId) => {
  assertObjectId(returnId, "return request ID");

  const request = await ReturnRequest.findById(returnId).lean();

  if (!request) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Return request not found."
    );
  }

  return serializeReturnRequest(request);
};

const getReturnsForOrder = async (orderId, filter = {}) => {
  const requests = await ReturnRequest.find({
    orderId,
    ...filter,
  })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  return requests.map(serializeReturnRequest);
};

/**
 * Writes one full-item refund. The vendor ledger reversal, the immutable
 * refund record and the item's refunded amount commit together. The
 * compare-and-set on refundedAmount/status guarantees only one refund wins a
 * race. Returns null for cancelled items that never accrued earnings only at
 * the ledger stage; every other write is required.
 */
const applyItemRefund = async ({
  order,
  orderItem,
  adminId,
  reason,
  restock = true,
  session,
}) => {
  if (orderItem.status !== "delivered") {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Only delivered items can be refunded."
    );
  }

  const lineTotal = getItemLineTotal(orderItem);
  const refundedAmount = roundMoney(orderItem.refundedAmount || 0);
  const remaining = roundMoney(lineTotal - refundedAmount);

  if (!Number.isFinite(remaining) || remaining <= 0) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "This item has already been fully refunded."
    );
  }

  const reversal = await vendorLedgerService.appendItemReversal({
    orderItem,
    amount: remaining,
    reason,
    changedBy: adminId,
    session,
  });

  const refundedAt = new Date();
  const refundRecord = {
    amount: remaining,
    reason,
    refundedBy: adminId,
    refundedAt,
    ledgerEntryId: reversal?._id || null,
  };

  // Legacy documents may be missing the refundedAmount field entirely, so
  // treat 0 as matching both an explicit 0 and a missing value.
  const refundedAmountFilter =
    refundedAmount === 0
      ? {
          $or: [
            { refundedAmount: 0 },
            { refundedAmount: { $exists: false } },
            { refundedAmount: null },
          ],
        }
      : { refundedAmount };

  const updatedItem = await OrderItem.findOneAndUpdate(
    {
      _id: orderItem._id,
      orderId: order._id,
      status: "delivered",
      ...refundedAmountFilter,
    },
    {
      $inc: { refundedAmount: remaining },
      $push: { refunds: refundRecord },
    },
    {
      session,
      returnDocument: "after",
      runValidators: true,
    }
  );

  if (!updatedItem) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "This item's refund state changed during the update. Please refresh and try again."
    );
  }

  if (restock) {
    await restoreOrderItemStock(updatedItem, session);
  }

  return {
    updatedItem,
    refundAmount: remaining,
    reversal,
  };
};

/**
 * Recomputes the parent order refund totals and payment status from its items
 * inside the caller's transaction.
 */
const syncOrderRefundState = async ({ orderId, session }) => {
  const items = await OrderItem.find({ orderId }).session(
    session
  );

  const refundedItemsTotal = roundMoney(
    items.reduce(
      (total, item) =>
        total + roundMoney(item.refundedAmount || 0),
      0
    )
  );

  const activeItems = items.filter(
    (item) => item.status !== "cancelled"
  );

  const fullyRefunded =
    activeItems.length > 0 &&
    activeItems.every(
      (item) => getRemainingRefundable(item) <= 0
    );

  let paymentStatus;

  if (refundedItemsTotal > 0) {
    paymentStatus = fullyRefunded
      ? "refunded"
      : "partially_refunded";
  }

  const update = { refundedItemsTotal };

  if (paymentStatus) {
    update.paymentStatus = paymentStatus;
  }

  const updatedOrder = await Order.findByIdAndUpdate(
    orderId,
    { $set: update },
    { session, returnDocument: "after" }
  );

  if (!updatedOrder) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Order could not be updated after the refund."
    );
  }

  return updatedOrder;
};

const createReturnRequest = async ({
  orderId,
  orderItemId,
  userId,
  reason,
}) => {
  assertObjectId(orderId, "order ID");
  assertObjectId(orderItemId, "order item ID");
  assertObjectId(userId, "user ID");

  const normalizedReason = normalizeReason(
    reason,
    "Return reason"
  );

  const session = await mongoose.startSession();

  let request;

  try {
    try {
      await session.withTransaction(async () => {
        const order = await Order.findOne({
          _id: orderId,
          user: userId,
        }).session(session);

        if (!order) {
          throw new ApiError(
            HTTP_STATUS.NOT_FOUND,
            "Order not found."
          );
        }

        const orderItem = await OrderItem.findOne({
          _id: orderItemId,
          orderId: order._id,
        }).session(session);

        if (!orderItem) {
          throw new ApiError(
            HTTP_STATUS.NOT_FOUND,
            "Order item not found."
          );
        }

        if (orderItem.status !== "delivered") {
          throw new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            "Only delivered items can be returned."
          );
        }

        if (!orderItem.deliveredAt) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            "This item's delivery date is unavailable. Please contact support."
          );
        }

        if (!isReturnWindowOpen(orderItem)) {
          throw new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            "The return window for this item has closed."
          );
        }

        const remaining = getRemainingRefundable(orderItem);

        if (remaining <= 0) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            "This item has already been fully refunded."
          );
        }

        const existingPending = await ReturnRequest.findOne({
          orderItemId: orderItem._id,
          status: "pending",
        }).session(session);

        if (existingPending) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            "A return request for this item is already in progress."
          );
        }

        const lineSnapshot = getOrderLineSnapshot(
          order,
          orderItem
        );

        const [created] = await ReturnRequest.create(
          [
            {
              orderId: order._id,
              orderItemId: orderItem._id,
              vendorId: orderItem.vendorId,
              userId,
              orderNumber: order.orderNumber,
              productName:
                lineSnapshot?.product?.name ||
                orderItem.sku ||
                "Product",
              sku: orderItem.sku,
              image: lineSnapshot?.product?.image || "",
              quantity: orderItem.quantity,
              amount: getItemLineTotal(orderItem),
              reason: normalizedReason,
              status: "pending",
              source: "customer",
              restock: true,
              activeKey: getActiveKey(orderItem._id),
            },
          ],
          { session }
        );

        request = created;
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "A return request for this item is already in progress."
        );
      }

      throw error;
    }
  } finally {
    await session.endSession();
  }

  const serializedRequest = serializeReturnRequest(request);

  void customerNotificationService
    .notifyReturnRequested({ request: serializedRequest })
    .catch(() => {});

  return serializedRequest;
};

const cancelReturnRequest = async ({ returnId, userId }) => {
  assertObjectId(returnId, "return request ID");
  assertObjectId(userId, "user ID");

  const updated = await ReturnRequest.findOneAndUpdate(
    {
      _id: returnId,
      userId,
      status: "pending",
    },
    {
      $set: {
        status: "cancelled",
        decidedAt: new Date(),
        decisionNote: "Cancelled by customer.",
      },
      $unset: { activeKey: 1 },
    },
    { returnDocument: "after", runValidators: true }
  );

  if (!updated) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "This return request can no longer be cancelled."
    );
  }

  return serializeReturnRequest(updated);
};

const rejectReturn = async ({ returnId, adminId, reason }) => {
  assertObjectId(returnId, "return request ID");
  assertObjectId(adminId, "admin ID");

  const normalizedReason = normalizeReason(
    reason,
    "Rejection reason"
  );

  const session = await mongoose.startSession();

  let result;

  try {
    await session.withTransaction(async () => {
      const request = await ReturnRequest.findById(
        returnId
      ).session(session);

      if (!request) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Return request not found."
        );
      }

      if (request.status !== "pending") {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This return request has already been handled."
        );
      }

      const decidedAt = new Date();

      const updated = await ReturnRequest.findOneAndUpdate(
        {
          _id: request._id,
          status: "pending",
        },
        {
          $set: {
            status: "rejected",
            decisionNote: normalizedReason,
            decidedBy: adminId,
            decidedAt,
          },
          $unset: { activeKey: 1 },
        },
        {
          session,
          returnDocument: "after",
          runValidators: true,
        }
      );

      if (!updated) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This return request has already been handled."
        );
      }

      await auditService.recordAuditEvent({
        actorId: adminId,
        action: "return.rejected",
        entityType: "ReturnRequest",
        entityId: updated._id,
        before: { status: "pending" },
        after: {
          status: "rejected",
          orderNumber: updated.orderNumber,
        },
        reason: normalizedReason,
        session,
      });

      result = updated;
    });
  } finally {
    await session.endSession();
  }

  const serializedRequest = serializeReturnRequest(result);

  void customerNotificationService
    .notifyReturnRejected({ request: serializedRequest })
    .catch(() => {});

  return {
    request: serializedRequest,
  };
};

const finalizeRefundRequest = async ({
  request,
  order,
  orderItem,
  adminId,
  note,
  restock,
  session,
  action,
}) => {
  const normalizedNote = String(note || "").trim();

  if (normalizedNote.length > 500) {
    throwBadRequest("Note cannot exceed 500 characters.");
  }

  const reason = normalizedNote || request.reason;

  const refund = await applyItemRefund({
    order,
    orderItem,
    adminId,
    reason,
    restock,
    session,
  });

  const updatedOrder = await syncOrderRefundState({
    orderId: order._id,
    session,
  });

  const refundedAt = new Date();

  const updatedRequest = await ReturnRequest.findOneAndUpdate(
    {
      _id: request._id,
      status: "pending",
    },
    {
      $set: {
        status: "refunded",
        restock: Boolean(restock),
        decisionNote: normalizedNote,
        decidedBy: adminId,
        decidedAt: refundedAt,
        refundAmount: refund.refundAmount,
        refundedAt,
        ledgerEntryId: refund.reversal?._id || null,
      },
      $unset: { activeKey: 1 },
    },
    {
      session,
      returnDocument: "after",
      runValidators: true,
    }
  );

  if (!updatedRequest) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "This return request has already been handled."
    );
  }

  await auditService.recordAuditEvent({
    actorId: adminId,
    action,
    entityType: "ReturnRequest",
    entityId: updatedRequest._id,
    before: { status: "pending" },
    after: {
      status: "refunded",
      orderNumber: updatedRequest.orderNumber,
      refundAmount: refund.refundAmount,
      restock: Boolean(restock),
    },
    reason,
    session,
  });

  return {
    request: updatedRequest,
    order: updatedOrder,
    item: refund.updatedItem,
  };
};

const approveReturn = async ({
  returnId,
  adminId,
  note = "",
  restock = true,
}) => {
  assertObjectId(returnId, "return request ID");
  assertObjectId(adminId, "admin ID");

  const session = await mongoose.startSession();

  let result;

  try {
    await session.withTransaction(async () => {
      const request = await ReturnRequest.findById(
        returnId
      ).session(session);

      if (!request) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Return request not found."
        );
      }

      if (request.status !== "pending") {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This return request has already been handled."
        );
      }

      const order = await Order.findById(request.orderId).session(
        session
      );

      if (!order) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order not found."
        );
      }

      const orderItem = await OrderItem.findOne({
        _id: request.orderItemId,
        orderId: order._id,
      }).session(session);

      if (!orderItem) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order item not found."
        );
      }

      result = await finalizeRefundRequest({
        request,
        order,
        orderItem,
        adminId,
        note,
        restock: restock !== false,
        session,
        action: "return.refunded",
      });
    });
  } finally {
    await session.endSession();
  }

  const serializedRequest = serializeReturnRequest(result.request);

  void customerNotificationService
    .notifyReturnRefunded({ request: serializedRequest })
    .catch(() => {});

  return {
    request: serializedRequest,
    order: {
      _id: result.order._id,
      orderNumber: result.order.orderNumber,
      status: result.order.status,
      paymentStatus: result.order.paymentStatus,
      refundedItemsTotal: roundMoney(
        result.order.refundedItemsTotal || 0
      ),
    },
    item: serializeOrderItem(result.item),
  };
};

const refundOrderItemDirect = async ({
  orderId,
  orderItemId,
  adminId,
  reason,
  restock = true,
}) => {
  assertObjectId(orderId, "order ID");
  assertObjectId(orderItemId, "order item ID");
  assertObjectId(adminId, "admin ID");

  const normalizedReason = normalizeReason(reason, "Refund reason");

  const session = await mongoose.startSession();

  let result;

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
        _id: orderItemId,
        orderId: order._id,
      }).session(session);

      if (!orderItem) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order item not found."
        );
      }

      if (orderItem.status !== "delivered") {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "Only delivered items can be refunded."
        );
      }

      const existingPending = await ReturnRequest.findOne({
        orderItemId: orderItem._id,
        status: "pending",
      }).session(session);

      if (existingPending) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "A customer return request is pending for this item. Approve or reject it instead."
        );
      }

      const lineSnapshot = getOrderLineSnapshot(
        order,
        orderItem
      );

      const [created] = await ReturnRequest.create(
        [
          {
            orderId: order._id,
            orderItemId: orderItem._id,
            vendorId: orderItem.vendorId,
            userId: order.user || adminId,
            orderNumber: order.orderNumber,
            productName:
              lineSnapshot?.product?.name ||
              orderItem.sku ||
              "Product",
            sku: orderItem.sku,
            image: lineSnapshot?.product?.image || "",
            quantity: orderItem.quantity,
            amount: getItemLineTotal(orderItem),
            reason: normalizedReason,
            status: "pending",
            source: "admin",
            restock: restock !== false,
            activeKey: getActiveKey(orderItem._id),
          },
        ],
        { session }
      );

      result = await finalizeRefundRequest({
        request: created,
        order,
        orderItem,
        adminId,
        note: "",
        restock: restock !== false,
        session,
        action: "return.refunded",
      });
    });
  } finally {
    await session.endSession();
  }

  const serializedRequest = serializeReturnRequest(result.request);

  void customerNotificationService
    .notifyReturnRefunded({ request: serializedRequest })
    .catch(() => {});

  return {
    request: serializedRequest,
    order: {
      _id: result.order._id,
      orderNumber: result.order.orderNumber,
      status: result.order.status,
      paymentStatus: result.order.paymentStatus,
      refundedItemsTotal: roundMoney(
        result.order.refundedItemsTotal || 0
      ),
    },
    item: serializeOrderItem(result.item),
  };
};

const refundService = {
  approveReturn,
  cancelReturnRequest,
  createReturnRequest,
  getReturnById,
  getReturnsForOrder,
  getReturnWindowEndsAt,
  getRemainingRefundable,
  isReturnWindowOpen,
  listReturns,
  refundOrderItemDirect,
  rejectReturn,
  serializeReturnRequest,
};

export {
  approveReturn,
  cancelReturnRequest,
  createReturnRequest,
  getRemainingRefundable,
  getReturnById,
  getReturnsForOrder,
  getReturnWindowEndsAt,
  isReturnWindowOpen,
  listReturns,
  refundOrderItemDirect,
  rejectReturn,
  serializeReturnRequest,
};
export default refundService;
