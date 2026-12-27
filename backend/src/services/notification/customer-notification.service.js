import { createHash } from "node:crypto";

import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import CustomerEmailEvent from "../../models/notification/CustomerEmailEvent.model.js";
import customerEmailService from "../email/customer-email.service.js";
import { isSmtpConfigured } from "../../config/integrations.js";
import { parseBooleanFlag } from "../../config/features.js";
import logger from "../../utils/logger.js";
import { decryptGuestAccessToken } from "../../utils/guestOrderToken.js";

// Customer notifications are best-effort and run after the business
// transaction commits. A mail failure must never fail an order or return
// flow. Each event is claimed in CustomerEmailEvent by a deterministic key so
// retries and duplicate triggers never send the same email twice.

const STALE_LOCK_MS = 5 * 60 * 1000;
const MAX_ERROR_LENGTH = 500;

const isCustomerNotificationsEnabled = () => {
  if (
    !parseBooleanFlag(process.env.CUSTOMER_NOTIFICATIONS_ENABLED, true)
  ) {
    return false;
  }

  if (process.env.NODE_TEST_CONTEXT) {
    return false;
  }

  return isSmtpConfigured();
};

const normalizeEmail = (email) =>
  String(email || "").trim().toLowerCase();

const getOrderRecipient = (order) => {
  const email = normalizeEmail(order?.customer?.email);

  if (!email) return null;

  return {
    email,
    fullName: order?.customer?.fullName || "Customer",
  };
};

const getClientBaseUrl = () =>
  (process.env.CLIENT_URL || "").trim().replace(/\/+$/, "");

const buildOrderUrl = (order, guestAccessToken = null) => {
  const baseUrl = getClientBaseUrl();

  if (!baseUrl) return null;

  if (order.user) {
    return `${baseUrl}/account/orders/${order._id}`;
  }

  let token = guestAccessToken;

  if (!token && order.guestAccessTokenEncrypted) {
    try {
      token = decryptGuestAccessToken(order.guestAccessTokenEncrypted);
    } catch {
      token = null;
    }
  }

  if (!token) {
    return `${baseUrl}/shop`;
  }

  return `${baseUrl}/order-confirmation/${encodeURIComponent(
    String(order._id)
  )}?token=${encodeURIComponent(token)}`;
};

const resolveOrderForEmail = async (
  orderId,
  { includeGuestToken = false } = {}
) => {
  const query = Order.findById(orderId);

  if (includeGuestToken) {
    query.select("+guestAccessTokenEncrypted");
  }

  return query.lean();
};

const resolveOrderForRequest = async (request) => {
  const order = await resolveOrderForEmail(request.orderId, {
    includeGuestToken: true,
  });

  return order;
};

const getOrderLineForItem = (order, orderItem) => {
  const sourceLineKey = String(orderItem?.sourceLineKey || "");
  const separatorIndex = sourceLineKey.lastIndexOf(":");
  const index = Number(sourceLineKey.slice(separatorIndex + 1));

  if (!Number.isInteger(index) || index < 0) return null;

  return order?.items?.[index] || null;
};

const serializeNotificationItems = (order, items = []) =>
  items.map((orderItem) => {
    const line = getOrderLineForItem(order, orderItem);

    return {
      name:
        line?.product?.name ||
        orderItem.productName ||
        orderItem.sku ||
        "Product",
      sku: orderItem.sku || line?.product?.sku || "",
      quantity: Number(orderItem.quantity) || 0,
    };
  });

const getItemTransitionMarker = (items = []) =>
  items
    .map((item) => {
      const history = Array.isArray(item.history) ? item.history : [];
      const lastEntry = history[history.length - 1] || null;
      const changedAt = lastEntry?.changedAt
        ? new Date(lastEntry.changedAt).toISOString()
        : "";
      const status = lastEntry?.status || item.status || "";

      return `${String(item._id)}:${status}:${changedAt}`;
    })
    .sort()
    .join("|");

const buildEventKey = (eventType, entityId, detail = "") => {
  const digest = createHash("sha256")
    .update(String(detail ?? ""))
    .digest("hex")
    .slice(0, 32);

  return `${eventType}:${String(entityId)}:${digest}`;
};

const toObjectIdOrNull = (value) =>
  mongoose.isValidObjectId(value) ? value : null;

const truncateError = (error) =>
  String(error?.message || error || "Unknown email delivery error").slice(
    0,
    MAX_ERROR_LENGTH
  );

const claimEvent = async ({
  eventKey,
  eventType,
  orderId,
  recipientEmail,
}) => {
  const now = new Date();

  try {
    return await CustomerEmailEvent.create({
      eventKey,
      eventType,
      orderId: toObjectIdOrNull(orderId),
      recipientEmail,
      status: "processing",
      attempts: 1,
      lockedAt: now,
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }

  const staleBefore = new Date(now.getTime() - STALE_LOCK_MS);

  return CustomerEmailEvent.findOneAndUpdate(
    {
      eventKey,
      $or: [
        { status: "failed" },
        { status: "processing", lockedAt: { $lt: staleBefore } },
      ],
    },
    {
      $set: { status: "processing", lockedAt: now, lastError: "" },
      $inc: { attempts: 1 },
    },
    { returnDocument: "after", runValidators: true }
  );
};

const deliver = async ({ eventKey, eventType, orderId, recipientEmail, send }) => {
  let claimed;

  try {
    claimed = await claimEvent({
      eventKey,
      eventType,
      orderId,
      recipientEmail,
    });
  } catch (error) {
    logger.error("customer.notification.claim-failed", {
      eventKey,
      eventType,
      orderId: String(orderId),
      error: truncateError(error),
    });
    return;
  }

  // Already sent, or another worker is currently delivering the same event.
  if (!claimed) return;

  try {
    await send();

    await CustomerEmailEvent.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: "sent",
          sentAt: new Date(),
          lockedAt: null,
          lastError: "",
        },
      }
    );
  } catch (error) {
    const message = truncateError(error);

    logger.error("customer.notification.send-failed", {
      eventKey,
      eventType,
      orderId: String(orderId),
      attempts: claimed.attempts,
      error: message,
    });

    await CustomerEmailEvent.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: "failed",
          lockedAt: null,
          lastError: message,
        },
      }
    ).catch(() => {});
  }
};

const runSafely = async (eventType, orderId, handler) => {
  try {
    await handler();
  } catch (error) {
    logger.error("customer.notification.failed", {
      eventType,
      orderId: String(orderId),
      error: truncateError(error),
    });
  }
};

const notifyOrderConfirmation = async ({
  orderId,
  guestAccessToken = null,
}) => {
  if (!isCustomerNotificationsEnabled()) return;

  await runSafely("order.confirmation", orderId, async () => {
    const order = await resolveOrderForEmail(orderId, {
      includeGuestToken: !guestAccessToken,
    });

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    await deliver({
      eventKey: buildEventKey("order.confirmation", order._id, "placed"),
      eventType: "order.confirmation",
      orderId: order._id,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendOrderConfirmationEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          order,
          orderUrl: buildOrderUrl(order, guestAccessToken),
        }),
    });
  });
};

const notifyOrderItemsShipped = async ({ orderId, items = [] }) => {
  if (
    !isCustomerNotificationsEnabled() ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return;
  }

  await runSafely("order.shipped", orderId, async () => {
    const order = await resolveOrderForEmail(orderId, {
      includeGuestToken: true,
    });

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    const marker = getItemTransitionMarker(items);

    await deliver({
      eventKey: buildEventKey("order.shipped", order._id, marker),
      eventType: "order.shipped",
      orderId: order._id,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendOrderShippedEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          order,
          items: serializeNotificationItems(order, items),
          orderUrl: buildOrderUrl(order),
        }),
    });
  });
};

const notifyOrderItemsDelivered = async ({ orderId, items = [] }) => {
  if (
    !isCustomerNotificationsEnabled() ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return;
  }

  await runSafely("order.delivered", orderId, async () => {
    const order = await resolveOrderForEmail(orderId, {
      includeGuestToken: true,
    });

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    const marker = getItemTransitionMarker(items);

    await deliver({
      eventKey: buildEventKey("order.delivered", order._id, marker),
      eventType: "order.delivered",
      orderId: order._id,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendOrderDeliveredEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          order,
          items: serializeNotificationItems(order, items),
          orderUrl: buildOrderUrl(order),
        }),
    });
  });
};

const notifyOrderCancelled = async ({
  orderId,
  items = [],
  reason = "",
  wholeOrder = false,
}) => {
  if (
    !isCustomerNotificationsEnabled() ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return;
  }

  const eventType = wholeOrder ? "order.cancelled" : "order.items_cancelled";

  await runSafely(eventType, orderId, async () => {
    const order = await resolveOrderForEmail(orderId, {
      includeGuestToken: true,
    });

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    const marker = `${wholeOrder ? "whole" : "partial"}|${getItemTransitionMarker(
      items
    )}`;

    await deliver({
      eventKey: buildEventKey(eventType, order._id, marker),
      eventType,
      orderId: order._id,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendOrderCancelledEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          order,
          items: serializeNotificationItems(order, items),
          reason,
          wholeOrder,
          orderUrl: buildOrderUrl(order),
        }),
    });
  });
};

const notifyReturnRequested = async ({ request }) => {
  if (!isCustomerNotificationsEnabled() || !request?.orderId) return;

  await runSafely("return.requested", request.orderId, async () => {
    const order = await resolveOrderForRequest(request);

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    await deliver({
      eventKey: buildEventKey(
        "return.requested",
        request._id,
        `${request.orderId}:${request.orderItemId}`
      ),
      eventType: "return.requested",
      orderId: request.orderId,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendReturnRequestedEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          request,
          orderUrl: buildOrderUrl(order),
        }),
    });
  });
};

const notifyReturnRejected = async ({ request }) => {
  if (!isCustomerNotificationsEnabled() || !request?.orderId) return;

  await runSafely("return.rejected", request.orderId, async () => {
    const order = await resolveOrderForRequest(request);

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    await deliver({
      eventKey: buildEventKey(
        "return.rejected",
        request._id,
        `${request.orderId}:rejected`
      ),
      eventType: "return.rejected",
      orderId: request.orderId,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendReturnRejectedEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          request,
          orderUrl: buildOrderUrl(order),
        }),
    });
  });
};

const notifyReturnRefunded = async ({ request }) => {
  if (!isCustomerNotificationsEnabled() || !request?.orderId) return;

  await runSafely("return.refunded", request.orderId, async () => {
    const order = await resolveOrderForRequest(request);

    if (!order) return;

    const recipient = getOrderRecipient(order);

    if (!recipient) return;

    await deliver({
      eventKey: buildEventKey(
        "return.refunded",
        request._id,
        `${request.orderId}:refunded`
      ),
      eventType: "return.refunded",
      orderId: request.orderId,
      recipientEmail: recipient.email,
      send: () =>
        customerEmailService.sendReturnRefundedEmail({
          to: recipient.email,
          customerName: recipient.fullName,
          request,
          orderUrl: buildOrderUrl(order),
        }),
    });
  });
};

const customerNotificationService = {
  isCustomerNotificationsEnabled,
  notifyOrderCancelled,
  notifyOrderConfirmation,
  notifyOrderItemsDelivered,
  notifyOrderItemsShipped,
  notifyReturnRefunded,
  notifyReturnRejected,
  notifyReturnRequested,
};

export {
  buildEventKey,
  isCustomerNotificationsEnabled,
  notifyOrderCancelled,
  notifyOrderConfirmation,
  notifyOrderItemsDelivered,
  notifyOrderItemsShipped,
  notifyReturnRefunded,
  notifyReturnRejected,
  notifyReturnRequested,
};
export default customerNotificationService;
