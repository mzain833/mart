// Deterministic order status rules shared by the parent Order, OrderItem
// models and every fulfillment service. Keeping these in one pure module makes
// the derivation table-testable without a database.

const ORDER_STATUSES = Object.freeze([
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "partially_delivered",
  "cancelled",
]);

const ORDER_ITEM_STATUSES = Object.freeze([
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);

// Items move forward one lifecycle stage at a time. Cancellation is allowed
// only before an item ships.
const ORDER_ITEM_STATUS_SEQUENCE = Object.freeze([
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
]);

const CANCELLABLE_ORDER_ITEM_STATUSES = Object.freeze([
  "placed",
  "confirmed",
  "processing",
]);

const ORDER_ITEM_TRANSITIONS = Object.freeze({
  placed: Object.freeze(["confirmed", "cancelled"]),
  confirmed: Object.freeze(["processing", "cancelled"]),
  processing: Object.freeze(["shipped", "cancelled"]),
  shipped: Object.freeze(["delivered"]),
  delivered: Object.freeze([]),
  cancelled: Object.freeze([]),
});

const isOrderItemStatus = (status) =>
  ORDER_ITEM_STATUSES.includes(status);

const isValidOrderItemTransition = (from, to) =>
  Boolean(ORDER_ITEM_TRANSITIONS[from]?.includes(to));

/**
 * Derives the parent order status from its item statuses.
 *
 * Rules are applied in the order defined by the SRS:
 * 1. All items cancelled -> cancelled.
 * 2. All items delivered -> delivered.
 * 3. At least one delivered and any other not delivered (cancelled included)
 *    -> partially_delivered.
 * 4. Otherwise the minimum lifecycle stage among non-cancelled items.
 */
const deriveOrderStatus = (statuses = []) => {
  if (!Array.isArray(statuses) || statuses.length === 0) {
    throw new TypeError("At least one order item status is required.");
  }

  for (const status of statuses) {
    if (!isOrderItemStatus(status)) {
      throw new TypeError(`Unknown order item status: ${status}`);
    }
  }

  if (statuses.every((status) => status === "cancelled")) {
    return "cancelled";
  }

  if (statuses.every((status) => status === "delivered")) {
    return "delivered";
  }

  if (statuses.some((status) => status === "delivered")) {
    return "partially_delivered";
  }

  const activeStatuses = statuses.filter(
    (status) => status !== "cancelled"
  );

  return activeStatuses.reduce((minimum, status) =>
    ORDER_ITEM_STATUS_SEQUENCE.indexOf(status) <
    ORDER_ITEM_STATUS_SEQUENCE.indexOf(minimum)
      ? status
      : minimum
  );
};

const getOrderItemLineTotal = ({ unitPrice, quantity, discount = 0 }) => {
  const total =
    Number(unitPrice) * Number(quantity) - Number(discount || 0);

  return Math.round((total + Number.EPSILON) * 100) / 100;
};

const getCommissionAmount = (lineTotal, commissionRate) =>
  Math.round(
    (Number(lineTotal) * Number(commissionRate) + Number.EPSILON) * 100
  ) / 100;

export {
  CANCELLABLE_ORDER_ITEM_STATUSES,
  ORDER_ITEM_STATUSES,
  ORDER_ITEM_STATUS_SEQUENCE,
  ORDER_ITEM_TRANSITIONS,
  ORDER_STATUSES,
  deriveOrderStatus,
  getCommissionAmount,
  getOrderItemLineTotal,
  isOrderItemStatus,
  isValidOrderItemTransition,
};
