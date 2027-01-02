import User from "../../models/user/User.model.js";
import Vendor from "../../models/vendor/Vendor.Model.js";
import emailService from "../email/email.service.js";
import logger from "../../utils/logger.js";

// Notifications are best-effort: a mail failure must never fail a business
// transaction. The integration suite runs without SMTP, and
// VENDOR_NOTIFICATIONS_ENABLED=false disables delivery entirely.
const isNotificationsEnabled = () => {
  if (process.env.VENDOR_NOTIFICATIONS_ENABLED === "false") {
    return false;
  }

  if (process.env.NODE_TEST_CONTEXT) {
    return false;
  }

  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_APP_PASSWORD
  );
};

const getVendorRecipients = async (vendorIds) => {
  const normalizedIds = [
    ...new Set(
      vendorIds
        .filter((vendorId) => Boolean(vendorId))
        .map((vendorId) => String(vendorId))
    ),
  ];

  if (normalizedIds.length === 0) return [];

  const vendors = await Vendor.find({
    _id: { $in: normalizedIds },
  })
    .select("_id businessName ownerId")
    .lean();

  const owners = await User.find({
    _id: { $in: vendors.map((vendor) => vendor.ownerId) },
  })
    .select("_id fullName email isActive")
    .lean();

  const ownerById = new Map(
    owners.map((owner) => [String(owner._id), owner])
  );

  return vendors
    .map((vendor) => {
      const owner = ownerById.get(String(vendor.ownerId));

      if (!owner?.email || !owner.isActive) return null;

      return {
        vendorId: vendor._id,
        email: owner.email,
        fullName: owner.fullName,
        businessName: vendor.businessName,
      };
    })
    .filter(Boolean);
};

const notifyVendorStatusChange = async ({
  vendorId,
  status,
  reason = "",
}) => {
  if (!isNotificationsEnabled()) return;

  const [recipient] = await getVendorRecipients([vendorId]);

  if (!recipient) return;

  await emailService.sendVendorStatusEmail({
    ...recipient,
    status,
    reason,
  });
};

const notifyVendorNewOrder = async ({ order, orderItems = [] }) => {
  if (!isNotificationsEnabled()) return;

  if (!Array.isArray(orderItems) || orderItems.length === 0) {
    return;
  }

  const vendorItemsById = new Map();

  for (const orderItem of orderItems) {
    const vendorId = String(orderItem.vendorId);

    if (!vendorItemsById.has(vendorId)) {
      vendorItemsById.set(vendorId, []);
    }

    vendorItemsById.get(vendorId).push({
      name: orderItem.name || orderItem.sku || "Item",
      quantity: Number(orderItem.quantity) || 0,
    });
  }

  const recipients = await getVendorRecipients([
    ...vendorItemsById.keys(),
  ]);

  if (recipients.length === 0) return;

  await Promise.allSettled(
    recipients.map((recipient) =>
      emailService.sendVendorNewOrderEmail({
        ...recipient,
        orderNumber: order.orderNumber,
        customerName: order.customer?.fullName || "",
        items:
          vendorItemsById.get(String(recipient.vendorId)) || [],
        deliveryMethod: order.deliveryMethod,
      })
    )
  );
};

const notifyVendorPayoutRecorded = async ({
  vendorId,
  amount,
  currency,
  method,
  externalReference,
}) => {
  if (!isNotificationsEnabled()) return;

  const [recipient] = await getVendorRecipients([vendorId]);

  if (!recipient) {
    logger.warn("vendor.notification.recipient-missing", {
      vendorId: String(vendorId),
      event: "payout.recorded",
    });

    return;
  }

  await emailService.sendVendorPayoutEmail({
    ...recipient,
    amount,
    currency,
    method,
    externalReference,
  });
};

const notifyVendorPayoutAccountUpdated = async ({
  vendorId,
  action = "updated",
  method = "",
  maskedAccountNumber = "",
  verificationStatus = "unverified",
}) => {
  if (!isNotificationsEnabled()) return;

  const [recipient] = await getVendorRecipients([vendorId]);

  if (!recipient) {
    logger.warn("vendor.notification.recipient-missing", {
      vendorId: String(vendorId),
      event: "payout_account.updated",
    });

    return;
  }

  await emailService.sendVendorPayoutAccountUpdatedEmail({
    ...recipient,
    action,
    method,
    maskedAccountNumber,
    verificationStatus,
  });
};

const vendorNotificationService = {
  notifyVendorNewOrder,
  notifyVendorPayoutAccountUpdated,
  notifyVendorPayoutRecorded,
  notifyVendorStatusChange,
};

export default vendorNotificationService;

export {
  isNotificationsEnabled,
  notifyVendorNewOrder,
  notifyVendorPayoutAccountUpdated,
  notifyVendorPayoutRecorded,
  notifyVendorStatusChange,
};
