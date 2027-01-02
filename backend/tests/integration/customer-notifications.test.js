import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import Product from "../../src/models/product/Product.model.js";
import ShippingZone from "../../src/models/shipping/ShippingZone.model.js";
import Order from "../../src/models/order/Order.model.js";
import OrderItem from "../../src/models/order/OrderItem.model.js";
import ReturnRequest from "../../src/models/order/ReturnRequest.model.js";
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import CustomerEmailEvent from "../../src/models/notification/CustomerEmailEvent.model.js";
import orderService from "../../src/services/order/order.service.js";
import refundService from "../../src/services/order/refund.service.js";
import adminOrderService from "../../src/services/admin/admin-order.service.js";
import vendorOrderService from "../../src/services/vendor/vendor-order.service.js";
import customerNotificationService from "../../src/services/notification/customer-notification.service.js";
import customerEmailService from "../../src/services/email/customer-email.service.js";

const DATABASE_NAME = "nexamart_integration_test";
const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;
const NOTIFICATION_ENV_KEYS = [
  "NODE_TEST_CONTEXT",
  "CUSTOMER_NOTIFICATIONS_ENABLED",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_APP_PASSWORD",
  "CLIENT_URL",
];

const originalEnv = {};
const originalEmailSenders = {};
const sentEmails = [];
const createdUserIds = [];
const createdVendorIds = [];
const createdProductIds = [];
const createdOrderIds = [];
const createdShippingZoneIds = [];

let failDeliveredEmail = false;
let customer;
let admin;
let vendorOwner;
let vendor;
let product;
let shippingZone;

const customerPayload = {
  fullName: "Notifications Integration Customer",
  email: "",
  phone: "03001234567",
  addressLine1: "12 Notifications Avenue",
  addressLine2: "",
  city: "Notify City",
  province: "Notify Province",
  area: "Notify Area",
  postalCode: "54000",
};

const delay = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (
  condition,
  { timeout = 4000, interval = 25, label = "condition" } = {}
) => {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    if (await condition()) return;
    await delay(interval);
  }

  assert.fail(`Timed out waiting for ${label}.`);
};

const createUser = async (role, label) => {
  const user = await User.create({
    fullName: `Notify Test ${label}`,
    email: `notify-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "Integration-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);
  return user;
};

const createOrder = async ({
  label,
  userId = customer._id,
  quantity = 1,
  email = `notify-order-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
  idempotencyKey = `notify-${label}-${new mongoose.Types.ObjectId()}`,
}) =>
  orderService.createOrder({
    customer: {
      ...customerPayload,
      email,
    },
    items: [
      {
        productId: product._id.toString(),
        sku: product.sku,
        quantity,
      },
    ],
    deliveryMethod: "standard",
    paymentMethod: "cod",
    userId,
    idempotencyKey,
  });

const getEmailsForOrder = (type, orderId) =>
  sentEmails.filter(
    (entry) =>
      entry.type === type &&
      String(entry.payload.order?._id || entry.payload.request?.orderId) ===
        String(orderId)
  );

const deliverItemViaAdmin = async (orderId, itemId) => {
  for (const status of [
    "confirmed",
    "processing",
    "shipped",
    "delivered",
  ]) {
    await adminOrderService.updateAdminOrderItemStatus({
      orderId,
      itemId,
      status,
      reason: `Test transition to ${status}.`,
      adminId: admin._id,
    });
  }
};

before(async () => {
  assert.ok(
    integrationUri,
    "INTEGRATION_TEST_MONGODB_URI is required."
  );

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    DATABASE_NAME,
    "Unsafe database target. Notification tests require the dedicated integration database."
  );

  for (const key of NOTIFICATION_ENV_KEYS) {
    originalEnv[key] = process.env[key];
  }

  // Enable the real notification gate while intercepting the email service
  // layer so no SMTP connection is attempted.
  delete process.env.NODE_TEST_CONTEXT;
  process.env.CUSTOMER_NOTIFICATIONS_ENABLED = "true";
  process.env.SMTP_HOST = "smtp.notifications.test";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_USER = "notifications@example.test";
  process.env.SMTP_APP_PASSWORD = "notifications-test-password";
  process.env.CLIENT_URL = "https://shop.example.test";

  const senderNames = [
    "sendOrderConfirmationEmail",
    "sendOrderShippedEmail",
    "sendOrderDeliveredEmail",
    "sendOrderCancelledEmail",
    "sendReturnRequestedEmail",
    "sendReturnRejectedEmail",
    "sendReturnRefundedEmail",
  ];

  for (const senderName of senderNames) {
    originalEmailSenders[senderName] = customerEmailService[senderName];
  }

  customerEmailService.sendOrderConfirmationEmail = async (payload) => {
    sentEmails.push({ type: "order.confirmation", payload });
  };
  customerEmailService.sendOrderShippedEmail = async (payload) => {
    sentEmails.push({ type: "order.shipped", payload });
  };
  customerEmailService.sendOrderDeliveredEmail = async (payload) => {
    if (failDeliveredEmail) {
      throw new Error("Simulated SMTP outage");
    }
    sentEmails.push({ type: "order.delivered", payload });
  };
  customerEmailService.sendOrderCancelledEmail = async (payload) => {
    sentEmails.push({ type: "order.cancelled", payload });
  };
  customerEmailService.sendReturnRequestedEmail = async (payload) => {
    sentEmails.push({ type: "return.requested", payload });
  };
  customerEmailService.sendReturnRejectedEmail = async (payload) => {
    sentEmails.push({ type: "return.rejected", payload });
  };
  customerEmailService.sendReturnRefundedEmail = async (payload) => {
    sentEmails.push({ type: "return.refunded", payload });
  };

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(mongoose.connection.db.databaseName, DATABASE_NAME);

  // The outbox dedupe relies on the unique eventKey index, so wait for
  // Mongoose to finish building background indexes before running tests.
  await CustomerEmailEvent.init();

  [customer, admin, vendorOwner] = await Promise.all([
    createUser("customer", "customer"),
    createUser("admin", "admin"),
    createUser("customer", "vendor-owner"),
  ]);

  vendor = await Vendor.create({
    businessName: "Notifications Test Store",
    slug: `notifications-test-store-${new mongoose.Types.ObjectId()}`,
    ownerId: vendorOwner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString("0.10"),
  });

  createdVendorIds.push(vendor._id);

  vendorOwner.role = "vendor";
  vendorOwner.vendorId = vendor._id;
  await vendorOwner.save();

  product = await Product.create({
    sku: `NOTIFY-TEST-${new mongoose.Types.ObjectId()}`,
    slug: `notify-test-${new mongoose.Types.ObjectId()}`,
    vendorId: vendor._id,
    approvalStatus: "approved",
    name: "Notifications Test Product",
    category: "Integration Category",
    image: "https://cdn.example.com/products/notify-test.jpg",
    price: 100,
    description:
      "A product used by the customer notifications integration tests.",
    stock: 20,
    isActive: true,
  });

  createdProductIds.push(product._id);

  shippingZone = await ShippingZone.create({
    name: "Notifications Test Zone",
    city: customerPayload.city,
    province: customerPayload.province,
    area: customerPayload.area,
    deliveryFee: 50,
    isActive: true,
  });

  createdShippingZoneIds.push(shippingZone._id);
});

after(async () => {
  for (const [senderName, sender] of Object.entries(originalEmailSenders)) {
    customerEmailService[senderName] = sender;
  }

  for (const key of NOTIFICATION_ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }

  if (mongoose.connection.readyState === 0) return;

  if (createdOrderIds.length > 0) {
    await CustomerEmailEvent.deleteMany({
      orderId: { $in: createdOrderIds },
    });

    const returnIds = (
      await ReturnRequest.find({
        orderId: { $in: createdOrderIds },
      })
        .select("_id")
        .lean()
    ).map((request) => request._id);

    if (returnIds.length > 0) {
      await AuditEvent.deleteMany({
        entityId: { $in: returnIds },
      });

      await ReturnRequest.deleteMany({
        _id: { $in: returnIds },
      });
    }

    await OrderItem.deleteMany({
      orderId: { $in: createdOrderIds },
    });

    await Order.deleteMany({ _id: { $in: createdOrderIds } });
  }

  if (createdVendorIds.length > 0) {
    await VendorLedger.deleteMany({
      vendorId: { $in: createdVendorIds },
    });

    await VendorPayout.deleteMany({
      vendorId: { $in: createdVendorIds },
    });
  }

  if (createdProductIds.length > 0) {
    await Product.deleteMany({ _id: { $in: createdProductIds } });
  }

  if (createdVendorIds.length > 0) {
    await Vendor.deleteMany({ _id: { $in: createdVendorIds } });
  }

  if (createdShippingZoneIds.length > 0) {
    await ShippingZone.deleteMany({
      _id: { $in: createdShippingZoneIds },
    });
  }

  if (createdUserIds.length > 0) {
    await User.deleteMany({ _id: { $in: createdUserIds } });
  }

  await mongoose.disconnect();
});

test("guest order confirmation is sent once with the private guest access link", async () => {
  const label = "guest-confirmation";
  const email = `notify-order-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`;
  const idempotencyKey = `notify-${label}-replay-${new mongoose.Types.ObjectId()}`;
  const result = await createOrder({
    label,
    userId: null,
    email,
    idempotencyKey,
  });
  const order = result.order;
  createdOrderIds.push(order._id);

  await waitFor(
    () => getEmailsForOrder("order.confirmation", order._id).length === 1,
    { label: "guest confirmation email" }
  );

  const emails = getEmailsForOrder("order.confirmation", order._id);
  const { payload } = emails[0];

  assert.equal(emails.length, 1);
  assert.equal(payload.to, order.customer.email);
  assert.equal(payload.orderUrl.includes("/order-confirmation/"), true);
  assert.equal(
    payload.orderUrl.includes(`token=${result.guestAccessToken}`),
    true
  );

  // Replaying the same idempotency key must not trigger another email.
  const replay = await createOrder({
    label,
    userId: null,
    email,
    idempotencyKey,
  });

  assert.equal(replay.replayed, true);
  assert.equal(String(replay.order._id), String(order._id));
  await delay(100);
  assert.equal(getEmailsForOrder("order.confirmation", order._id).length, 1);

  // Triggering the notification again for the same order exercises the
  // outbox dedupe path directly.
  await customerNotificationService.notifyOrderConfirmation({
    orderId: order._id,
    guestAccessToken: result.guestAccessToken,
  });
  await delay(100);

  assert.equal(getEmailsForOrder("order.confirmation", order._id).length, 1);

  const event = await CustomerEmailEvent.findOne({
    orderId: order._id,
    eventType: "order.confirmation",
  }).lean();

  assert.ok(event);
  assert.equal(event.status, "sent");
  assert.equal(event.attempts, 1);
  assert.equal(event.recipientEmail, order.customer.email);
});

test("vendor shipped and delivered transitions send customer emails with account links", async () => {
  const result = await createOrder({ label: "vendor-lifecycle" });
  const order = result.order;
  createdOrderIds.push(order._id);

  await waitFor(
    () => getEmailsForOrder("order.confirmation", order._id).length === 1,
    { label: "order confirmation email" }
  );

  const orderItem = await OrderItem.findOne({ orderId: order._id });

  assert.ok(orderItem);

  for (const status of ["confirmed", "processing", "shipped"]) {
    await vendorOrderService.updateVendorOrderItemStatus({
      vendorId: vendor._id,
      userId: vendorOwner._id,
      orderId: order._id,
      itemId: orderItem._id,
      status,
      reason: `Vendor transition to ${status}.`,
    });
  }

  await waitFor(
    () => getEmailsForOrder("order.shipped", order._id).length === 1,
    { label: "shipped email" }
  );

  await vendorOrderService.updateVendorOrderItemStatus({
    vendorId: vendor._id,
    userId: vendorOwner._id,
    orderId: order._id,
    itemId: orderItem._id,
    status: "delivered",
    reason: "Vendor delivered the item.",
  });

  await waitFor(
    () => getEmailsForOrder("order.delivered", order._id).length === 1,
    { label: "delivered email" }
  );

  const shipped = getEmailsForOrder("order.shipped", order._id)[0].payload;
  const delivered = getEmailsForOrder("order.delivered", order._id)[0].payload;

  assert.equal(shipped.to, order.customer.email);
  assert.equal(delivered.to, order.customer.email);
  assert.equal(shipped.items[0].name, "Notifications Test Product");
  assert.equal(
    shipped.orderUrl,
    `https://shop.example.test/account/orders/${order._id}`
  );
  assert.equal(
    delivered.orderUrl,
    `https://shop.example.test/account/orders/${order._id}`
  );

  // Forcing the email sender to fail must not break the status transition
  // and must be recorded and logged by the outbox.
  failDeliveredEmail = true;

  try {
    const failedResult = await createOrder({ label: "smtp-failure" });
    const failedOrder = failedResult.order;
    createdOrderIds.push(failedOrder._id);
    const failedItem = await OrderItem.findOne({
      orderId: failedOrder._id,
    });

    await deliverItemViaAdmin(failedOrder._id, failedItem._id);

    await waitFor(
      async () => {
        const failedEvent = await CustomerEmailEvent.findOne({
          orderId: failedOrder._id,
          eventType: "order.delivered",
        }).lean();

        return failedEvent?.status === "failed";
      },
      { label: "failed delivery event" }
    );

    const persistedItem = await OrderItem.findById(failedItem._id).lean();

    assert.equal(persistedItem.status, "delivered");

    const failedEvent = await CustomerEmailEvent.findOne({
      orderId: failedOrder._id,
      eventType: "order.delivered",
    }).lean();

    assert.equal(failedEvent.attempts, 1);
    assert.match(failedEvent.lastError, /Simulated SMTP outage/);
  } finally {
    failDeliveredEmail = false;
  }
});

test("cancelling an order sends one cancellation email", async () => {
  const result = await createOrder({ label: "customer-cancel" });
  const order = result.order;
  createdOrderIds.push(order._id);

  await waitFor(
    () => getEmailsForOrder("order.confirmation", order._id).length === 1,
    { label: "order confirmation email" }
  );

  await orderService.cancelOrder(
    order._id,
    customer._id,
    "Changed my mind about this order."
  );

  await waitFor(
    () => getEmailsForOrder("order.cancelled", order._id).length === 1,
    { label: "order cancellation email" }
  );

  const emails = getEmailsForOrder("order.cancelled", order._id);
  const { payload } = emails[0];

  assert.equal(emails.length, 1);
  assert.equal(payload.to, order.customer.email);
  assert.equal(payload.wholeOrder, true);
  assert.equal(payload.reason, "Changed my mind about this order.");
  assert.equal(payload.items[0].name, "Notifications Test Product");
});

test("return lifecycle sends requested, rejected and refunded emails", async () => {
  const result = await createOrder({ label: "return-lifecycle" });
  const order = result.order;
  createdOrderIds.push(order._id);
  const orderItem = await OrderItem.findOne({ orderId: order._id });

  assert.ok(orderItem);

  await deliverItemViaAdmin(order._id, orderItem._id);

  await waitFor(
    () => getEmailsForOrder("order.delivered", order._id).length === 1,
    { label: "delivery email before return" }
  );

  const firstRequest = await refundService.createReturnRequest({
    orderId: order._id,
    orderItemId: orderItem._id,
    userId: customer._id,
    reason: "Item arrived damaged in transit.",
  });

  await waitFor(
    () => getEmailsForOrder("return.requested", order._id).length === 1,
    { label: "return requested email" }
  );

  assert.equal(
    getEmailsForOrder("return.requested", order._id)[0].payload.request.status,
    "pending"
  );

  await refundService.rejectReturn({
    returnId: firstRequest._id,
    adminId: admin._id,
    reason: "Photos of the damage were not provided.",
  });

  await waitFor(
    () => getEmailsForOrder("return.rejected", order._id).length === 1,
    { label: "return rejected email" }
  );

  const rejectedPayload =
    getEmailsForOrder("return.rejected", order._id)[0].payload;

  assert.equal(
    rejectedPayload.request.decisionNote,
    "Photos of the damage were not provided."
  );

  const secondRequest = await refundService.createReturnRequest({
    orderId: order._id,
    orderItemId: orderItem._id,
    userId: customer._id,
    reason: "Photos attached, requesting the return again.",
  });

  await waitFor(
    () => getEmailsForOrder("return.requested", order._id).length === 2,
    { label: "second return requested email" }
  );

  const approved = await refundService.approveReturn({
    returnId: secondRequest._id,
    adminId: admin._id,
    note: "Return approved after reviewing the photos.",
    restock: true,
  });

  await waitFor(
    () => getEmailsForOrder("return.refunded", order._id).length === 1,
    { label: "return refunded email" }
  );

  const refundedPayload =
    getEmailsForOrder("return.refunded", order._id)[0].payload;

  assert.equal(refundedPayload.to, order.customer.email);
  assert.equal(refundedPayload.request.refundAmount, approved.request.refundAmount);
  assert.equal(refundedPayload.request.source, "customer");

  // Re-notifying the same already sent event is a no-op.
  await customerNotificationService.notifyReturnRefunded({
    request: approved.request,
  });
  await delay(100);

  assert.equal(getEmailsForOrder("return.refunded", order._id).length, 1);
});

test("direct admin refund sends one refund email and no return-requested email", async () => {
  const result = await createOrder({ label: "direct-refund" });
  const order = result.order;
  createdOrderIds.push(order._id);
  const orderItem = await OrderItem.findOne({ orderId: order._id });

  await deliverItemViaAdmin(order._id, orderItem._id);

  await waitFor(
    () => getEmailsForOrder("order.delivered", order._id).length === 1,
    { label: "delivery email before direct refund" }
  );

  await refundService.refundOrderItemDirect({
    orderId: order._id,
    orderItemId: orderItem._id,
    adminId: admin._id,
    reason: "Goodwill refund approved by support.",
    restock: false,
  });

  await waitFor(
    () => getEmailsForOrder("return.refunded", order._id).length === 1,
    { label: "direct refund email" }
  );

  await delay(100);

  assert.equal(getEmailsForOrder("return.requested", order._id).length, 0);
  assert.equal(getEmailsForOrder("return.refunded", order._id).length, 1);

  const payload = getEmailsForOrder("return.refunded", order._id)[0].payload;

  assert.equal(payload.request.source, "admin");
  assert.equal(payload.request.refundAmount, 100);
});
