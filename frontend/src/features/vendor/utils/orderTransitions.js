/**
 * Valid order item status transitions, mirrored from the backend
 * (`backend/src/utils/orderStatus.js`). Items move forward one lifecycle
 * stage at a time; cancellation is allowed only before an item ships.
 */
export const ORDER_ITEM_TRANSITIONS = Object.freeze({
  placed: Object.freeze(["confirmed", "cancelled"]),
  confirmed: Object.freeze(["processing", "cancelled"]),
  processing: Object.freeze(["shipped", "cancelled"]),
  shipped: Object.freeze(["delivered"]),
  delivered: Object.freeze([]),
  cancelled: Object.freeze([]),
});

/**
 * Returns the statuses a vendor may move an item to from `currentStatus`.
 */
export const getValidNextStatuses = (currentStatus) => {
  return ORDER_ITEM_TRANSITIONS[currentStatus] ?? [];
};

/**
 * Returns true when `from` may transition to `to`.
 */
export const isValidOrderItemTransition = (from, to) => {
  return Boolean(ORDER_ITEM_TRANSITIONS[from]?.includes(to));
};
