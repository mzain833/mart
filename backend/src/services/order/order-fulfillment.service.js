import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import Product from "../../models/product/Product.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import {
  deriveOrderStatus,
  getCommissionAmount,
  getOrderItemLineTotal,
  isValidOrderItemTransition,
} from "../../utils/orderStatus.js";
import vendorLedgerService from "../vendor/vendor-ledger.service.js";

const roundMoney = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const decimalToNumber = (value) => {
  if (value === null || value === undefined) return 0;

  const parsed =
    typeof value === "number" ? value : Number(value.toString());

  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Public OrderItem shape. Commission and net amounts are derived from the
 * immutable per-item rate snapshot instead of being persisted, so a rate
 * change never rewrites historical order values.
 */
const serializeOrderItem = (orderItem) => {
  const plain = orderItem?.toObject
    ? orderItem.toObject()
    : { ...orderItem };

  const quantity = Number(plain.quantity) || 0;
  const unitPrice = decimalToNumber(plain.unitPrice);
  const discount = decimalToNumber(plain.discount);
  const commissionRate = decimalToNumber(plain.commissionRate);
  const lineTotal = getOrderItemLineTotal({
    unitPrice,
    quantity,
    discount,
  });
  const commissionAmount = getCommissionAmount(
    lineTotal,
    commissionRate
  );

  return {
    ...plain,
    quantity,
    unitPrice,
    discount,
    commissionRate,
    lineTotal,
    commissionAmount,
    netAmount: roundMoney(lineTotal - commissionAmount),
  };
};

const summarizeOrderItems = (items = []) => {
  const statusCounts = {};
  let subtotal = 0;
  let commission = 0;
  let net = 0;
  let cancelledSubtotal = 0;

  for (const item of items) {
    const serialized = serializeOrderItem(item);

    statusCounts[serialized.status] =
      (statusCounts[serialized.status] || 0) + 1;

    if (serialized.status === "cancelled") {
      cancelledSubtotal += serialized.lineTotal;
    } else {
      subtotal += serialized.lineTotal;
      commission += serialized.commissionAmount;
      net += serialized.netAmount;
    }
  }

  return {
    itemCount: items.length,
    statusCounts,
    subtotal: roundMoney(subtotal),
    commission: roundMoney(commission),
    net: roundMoney(net),
    cancelledSubtotal: roundMoney(cancelledSubtotal),
  };
};

const assertOrderItemsComplete = (order, orderItems) => {
  if (orderItems.length !== order.items.length) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Order item records are incomplete. Status update was not applied."
    );
  }
};

const indexOrderItemsBySourceLine = (order, orderItems) => {
  const itemsBySourceLine = new Map();

  for (const orderItem of orderItems) {
    if (itemsBySourceLine.has(orderItem.sourceLineKey)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        "Duplicate order item source keys detected."
      );
    }

    itemsBySourceLine.set(orderItem.sourceLineKey, orderItem);
  }

  for (let index = 0; index < order.items.length; index += 1) {
    const sourceLineKey = `${order._id.toString()}:${index}`;

    if (!itemsBySourceLine.has(sourceLineKey)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Order item ${sourceLineKey} is missing.`
      );
    }
  }

  return itemsBySourceLine;
};

const restoreOrderItemStock = async (orderItem, session) => {
  const productId = orderItem.productId;
  const quantity = Number(orderItem.quantity);

  if (
    !mongoose.isValidObjectId(productId) ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0
  ) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Order item contains invalid inventory data."
    );
  }

  const stockUpdate = await Product.updateOne(
    { _id: productId },
    { $inc: { stock: quantity } },
    { session }
  );

  if (stockUpdate.matchedCount !== 1) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Unable to restore product inventory."
    );
  }
};

/**
 * Applies one lifecycle transition to a single OrderItem.
 *
 * The update is a compare-and-set on the previously observed status so
 * concurrent transitions cannot both succeed. A cancellation restores stock
 * inside the same transaction as the status change.
 */
const applyOrderItemStatus = async ({
  orderId,
  orderItem,
  nextStatus,
  changedBy = null,
  reason = "",
  session,
  vendorId = null,
}) => {
  const previousStatus = orderItem.status;

  if (!isValidOrderItemTransition(previousStatus, nextStatus)) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      `Order item cannot move from ${previousStatus} to ${nextStatus}.`
    );
  }

  const changedAt = new Date();
  const filter = {
    _id: orderItem._id,
    orderId,
    status: previousStatus,
  };

  if (vendorId) {
    filter.vendorId = vendorId;
  }

  const update = {
    $set: {
      status: nextStatus,
    },
    $push: {
      history: {
        previousStatus,
        status: nextStatus,
        changedBy,
        reason,
        changedAt,
      },
    },
  };

  if (nextStatus === "delivered") {
    update.$set.deliveredAt = changedAt;
  }

  if (nextStatus === "cancelled") {
    update.$set.cancelledAt = changedAt;
  }

  const updatedItem = await OrderItem.findOneAndUpdate(
    filter,
    update,
    {
      session,
      returnDocument: "after",
      runValidators: true,
    }
  );

  if (!updatedItem) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Order item status changed during the update. Please refresh and try again."
    );
  }

  if (nextStatus === "cancelled") {
    await restoreOrderItemStock(updatedItem, session);
  }

  if (nextStatus === "delivered") {
    await vendorLedgerService.accrueDeliveredItem({
      orderItem: updatedItem,
      session,
    });
  }

  return updatedItem;
};

/**
 * Recomputes the parent order from its items after any item change.
 *
 * Parent status follows the SRS derivation rules. Parent totals change only
 * by the value of cancelled lines; the delivery fee is never recalculated.
 * Running inside a transaction means two concurrent item updates that both
 * rewrite the parent produce a write conflict, which Mongoose retries with a
 * fresh snapshot, yielding a correct final rollup.
 */
const recalculateParentOrder = async ({
  orderId,
  changedBy = null,
  reason = "",
  session,
}) => {
  const order = await Order.findById(orderId).session(session);

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  const orderItems = await OrderItem.find({
    orderId: order._id,
  }).session(session);

  if (orderItems.length === 0) {
    return order;
  }

  assertOrderItemsComplete(order, orderItems);

  const itemsBySourceLine = indexOrderItemsBySourceLine(
    order,
    orderItems
  );

  let activeSubtotal = 0;
  let cancelledSubtotal = 0;

  for (const [index, parentItem] of order.items.entries()) {
    const sourceLineKey = `${order._id.toString()}:${index}`;
    const orderItem = itemsBySourceLine.get(sourceLineKey);
    const lineTotal = Number(parentItem.lineTotal);

    if (!Number.isFinite(lineTotal) || lineTotal < 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        "Order contains invalid line totals."
      );
    }

    if (orderItem.status === "cancelled") {
      cancelledSubtotal += lineTotal;
    } else {
      activeSubtotal += lineTotal;
    }
  }

  const derivedStatus = deriveOrderStatus(
    orderItems.map((orderItem) => orderItem.status)
  );
  const subtotal = roundMoney(activeSubtotal);
  const total = roundMoney(activeSubtotal + Number(order.deliveryFee || 0));
  const cancelledItemsTotal = roundMoney(cancelledSubtotal);

  const update = {};
  const statusChanged = order.status !== derivedStatus;

  if (statusChanged) {
    update.status = derivedStatus;
  }

  if (roundMoney(order.subtotal) !== subtotal) {
    update.subtotal = subtotal;
  }

  if (roundMoney(order.total) !== total) {
    update.total = total;
  }

  if (
    roundMoney(order.cancelledItemsTotal || 0) !== cancelledItemsTotal
  ) {
    update.cancelledItemsTotal = cancelledItemsTotal;
  }

  if (
    derivedStatus === "cancelled" &&
    !order.cancellationReason &&
    reason
  ) {
    update.cancellationReason = reason;
  }

  if (Object.keys(update).length === 0) {
    return order;
  }

  const updateOperations = { $set: update };

  if (statusChanged) {
    updateOperations.$push = {
      statusHistory: {
        status: derivedStatus,
        previousStatus: order.status,
        changedBy,
        timestamp: new Date(),
        note:
          reason || `Order status updated to ${derivedStatus}.`,
      },
    };
  }

  const updatedOrder = await Order.findByIdAndUpdate(
    order._id,
    updateOperations,
    {
      session,
      returnDocument: "after",
      runValidators: false,
    }
  );

  if (!updatedOrder) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Order status changed during the update. Please refresh and try again."
    );
  }

  return updatedOrder;
};

const orderFulfillmentService = {
  applyOrderItemStatus,
  assertOrderItemsComplete,
  recalculateParentOrder,
  restoreOrderItemStock,
  serializeOrderItem,
  summarizeOrderItems,
};

export {
  applyOrderItemStatus,
  assertOrderItemsComplete,
  recalculateParentOrder,
  restoreOrderItemStock,
  roundMoney,
  serializeOrderItem,
  summarizeOrderItems,
};

export default orderFulfillmentService;
