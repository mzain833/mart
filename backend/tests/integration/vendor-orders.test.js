
import "dotenv/config";

import assert from "node:assert/strict";
import {
  after,
  before,
  test,
} from "node:test";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import Product from "../../src/models/product/Product.model.js";
import Category from "../../src/models/category/Category.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import ShippingZone from "../../src/models/shipping/ShippingZone.model.js";
import Order from "../../src/models/order/Order.model.js";
import OrderItem from "../../src/models/order/OrderItem.model.js";
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import orderService from "../../src/services/order/order.service.js";

// The self-service namespace is read once when the app is first imported.
process.env.FEATURE_VENDOR_SELF_SERVICE = "true";

const DATABASE_NAME = "nexamart_integration_test";
const ACCESS_COOKIE_NAME = "nexamart_access_token";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;
const suffix = new mongoose.Types.ObjectId().toString();

const createdUserIds = [];
const createdVendorIds = [];
const createdProductIds = [];
const createdOrderIds = [];
const createdCategoryIds = [];
const createdShippingZoneIds = [];

const users = {};
let vendorA;
let vendorB;
let productA;
let productB;
let shippingZone;
let mixedOrder;
let singleVendorOrder;
let app;
let server;
let baseUrl;

const customerPayload = {
  fullName: "Stage Three Customer",
  email: `stage-three-customer-${suffix}@nexamart.test`,
  phone: `03${String(Date.now()).slice(-9)}`,
  addressLine1: "12 Integration Avenue",
  addressLine2: "",
  city: `Fulfillment City ${suffix}`,
  province: "Integration Province",
  area: `Fulfillment Area ${suffix}`,
  postalCode: "54000",
};

const createUser = async (role, label) => {
  const user = await User.create({
    fullName: `Stage Three ${label}`,
    email: `stage-three-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "Integration-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  return user;
};

const createVendor = async (owner, label, commissionRate) => {
  const vendor = await Vendor.create({
    businessName: `Stage Three ${label} Store`,
    slug: `stage-three-${label}-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString(
      commissionRate
    ),
  });

  createdVendorIds.push(vendor._id);

  return vendor;
};

const createProduct = async (vendor, label, price, overrides = {}) => {
  const product = await Product.create({
    sku: `STAGE3-${label}-${new mongoose.Types.ObjectId()}`,
    slug: `stage-three-${label}-${new mongoose.Types.ObjectId()}`,
    vendorId: vendor._id,
    approvalStatus: "approved",
    name: `Stage Three ${label} Product`,
    category: "Integration Category",
    image: `https://cdn.example.com/products/stage-three-${label}.jpg`,
    price,
    description:
      "A product used by the Stage 3 order fulfillment integration tests.",
    stock: 10,
    isActive: true,
    ...overrides,
  });

  createdProductIds.push(product._id);

  return product;
};

const createAccessToken = (userId) =>
  jwt.sign(
    { sub: userId.toString() },
    process.env.JWT_SECRET,
    {
      issuer: "nexamart-api",
      audience: "nexamart-client",
      expiresIn: "5m",
    }
  );

const getCsrfCredentials = async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/auth/csrf-token`
  );

  assert.equal(response.status, 200);

  const cookies = response.headers.getSetCookie();

  assert.ok(
    cookies.length >= 2,
    "CSRF session and token cookies must be issued."
  );

  const cookiePairs = cookies.map((cookie) =>
    cookie.split(";")[0]
  );

  const sessionCookie = cookiePairs.find((cookie) =>
    cookie.startsWith(`${CSRF_SESSION_COOKIE}=`)
  );

  const tokenCookie = cookiePairs.find((cookie) =>
    cookie.startsWith(`${CSRF_TOKEN_COOKIE}=`)
  );

  assert.ok(sessionCookie, "CSRF session cookie is missing.");
  assert.ok(tokenCookie, "CSRF token cookie is missing.");

  const body = await response.json();

  assert.ok(
    body.data?.csrfToken,
    "CSRF response token is missing."
  );

  return {
    csrfToken: body.data.csrfToken,
    cookies: cookiePairs,
  };
};

const sendRequest = async ({
  path,
  method = "GET",
  user = null,
  body,
}) => {
  const cookies = [];
  let csrfToken;

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = await getCsrfCredentials();

    cookies.push(...csrf.cookies);
    csrfToken = csrf.csrfToken;
  }

  if (user) {
    cookies.push(
      `${ACCESS_COOKIE_NAME}=${createAccessToken(user._id)}`
    );
  }

  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
      ...(cookies.length > 0
        ? { Cookie: cookies.join("; ") }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
};

const readJson = async (response) => {
  const body = await response.json();

  return { response, body };
};

const createOrder = async (label, items) => {
  const result = await orderService.createOrder({
    customer: {
      ...customerPayload,
      email: `stage-three-order-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    },
    items,
    deliveryMethod: "standard",
    paymentMethod: "cod",
    userId: users.customer._id,
    idempotencyKey: `stage-three-${label}-${new mongoose.Types.ObjectId()}`,
  });

  createdOrderIds.push(result.order._id);

  return result.order;
};

const getOrderItemForVendor = async (orderId, vendorId) => {
  const orderItem = await OrderItem.findOne({
    orderId,
    vendorId,
  }).lean();

  assert.ok(
    orderItem,
    `An order item for vendor ${vendorId} must exist.`
  );

  return orderItem;
};

const patchItemStatus = (user, orderId, itemId, status, reason) =>
  sendRequest({
    path: `/api/v1/vendor/orders/${orderId}/items/${itemId}/status`,
    method: "PATCH",
    user,
    body: { status, ...(reason ? { reason } : {}) },
  });

before(async () => {
  assert.ok(
    integrationUri,
    "INTEGRATION_TEST_MONGODB_URI is required."
  );

  assert.ok(
    process.env.JWT_SECRET,
    "JWT_SECRET is required for authentication tests."
  );

  assert.ok(
    process.env.CSRF_SECRET,
    "CSRF_SECRET is required for CSRF tests."
  );

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    DATABASE_NAME,
    "Unsafe database target. Order tests require the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(
    mongoose.connection.db.databaseName,
    DATABASE_NAME
  );

  const [
    customer,
    admin,
    superAdmin,
    vendorAOwner,
    vendorBOwner,
  ] = await Promise.all([
    createUser("customer", "customer"),
    createUser("admin", "admin"),
    createUser("super_admin", "super-admin"),
    createUser("customer", "vendor-a-owner"),
    createUser("customer", "vendor-b-owner"),
  ]);

  vendorA = await createVendor(vendorAOwner, "vendor-a", "0.10");
  vendorB = await createVendor(vendorBOwner, "vendor-b", "0.20");

  vendorAOwner.role = "vendor";
  vendorAOwner.vendorId = vendorA._id;
  await vendorAOwner.save();

  vendorBOwner.role = "vendor";
  vendorBOwner.vendorId = vendorB._id;
  await vendorBOwner.save();

  users.customer = customer;
  users.admin = admin;
  users.superAdmin = superAdmin;
  users.vendorA = vendorAOwner;
  users.vendorB = vendorBOwner;

  productA = await createProduct(vendorA, "vendor-a", 100);
  productB = await createProduct(vendorB, "vendor-b", 50);

  shippingZone = await ShippingZone.create({
    name: "Stage Three Shipping",
    city: customerPayload.city,
    province: customerPayload.province,
    area: customerPayload.area,
    deliveryFee: 50,
    isActive: true,
  });

  createdShippingZoneIds.push(shippingZone._id);

  mixedOrder = await createOrder("mixed", [
    {
      productId: productA._id.toString(),
      sku: productA.sku,
      quantity: 2,
    },
    {
      productId: productB._id.toString(),
      sku: productB.sku,
      quantity: 1,
    },
  ]);

  singleVendorOrder = await createOrder("single-vendor", [
    {
      productId: productB._id.toString(),
      sku: productB.sku,
      quantity: 1,
    },
  ]);

  const { default: loadedApp } = await import("../../src/app.js");

  app = loadedApp;

  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1");

    server.once("listening", resolve);
    server.once("error", reject);
  });

  const address = server.address();

  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  if (mongoose.connection.readyState !== 0) {
    if (createdOrderIds.length > 0) {
      await OrderItem.deleteMany({
        orderId: { $in: createdOrderIds },
      });

      await Order.deleteMany({
        _id: { $in: createdOrderIds },
      });
    }

    if (createdVendorIds.length > 0) {
      // Delivered items accrue ledger entries, so remove the settlement rows
      // created by this file before deleting its vendors.
      await VendorLedger.deleteMany({
        vendorId: { $in: createdVendorIds },
      });

      await VendorPayout.deleteMany({
        vendorId: { $in: createdVendorIds },
      });
    }

    if (createdProductIds.length > 0) {
      await Product.deleteMany({
        _id: { $in: createdProductIds },
      });
    }

    if (createdCategoryIds.length > 0) {
      await AuditEvent.deleteMany({
        entityType: "Category",
        entityId: { $in: createdCategoryIds },
      });

      await Category.deleteMany({
        _id: { $in: createdCategoryIds },
      });
    }

    if (createdVendorIds.length > 0) {
      await Vendor.deleteMany({
        _id: { $in: createdVendorIds },
      });
    }

    if (createdShippingZoneIds.length > 0) {
      await ShippingZone.deleteMany({
        _id: { $in: createdShippingZoneIds },
      });
    }

    if (createdUserIds.length > 0) {
      await User.deleteMany({
        _id: { $in: createdUserIds },
      });
    }

    await mongoose.disconnect();
  }
});

test("a mixed-vendor order is split into scoped vendor views", async () => {
  const vendorAList = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/orders",
      user: users.vendorA,
    })
  );

  assert.equal(vendorAList.response.status, 200);
  assert.equal(vendorAList.body.data.orders.length, 1);

  const vendorAOrder = vendorAList.body.data.orders[0];

  assert.equal(vendorAOrder._id, String(mixedOrder._id));
  assert.equal(vendorAOrder.items.length, 1);
  assert.equal(
    String(vendorAOrder.items[0].vendorId),
    String(vendorA._id)
  );
  assert.equal(vendorAOrder.items[0].commissionRate, 0.1);
  assert.equal(vendorAOrder.items[0].lineTotal, 200);
  assert.equal(vendorAOrder.items[0].commissionAmount, 20);
  assert.equal(vendorAOrder.items[0].netAmount, 180);
  assert.equal(vendorAOrder.itemSummary.itemCount, 1);
  assert.equal(vendorAOrder.totals.subtotal, 200);
  assert.equal(vendorAOrder.customer.fullName, customerPayload.fullName);

  const vendorBList = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/orders",
      user: users.vendorB,
    })
  );

  assert.equal(vendorBList.response.status, 200);
  assert.equal(vendorBList.body.data.orders.length, 2);

  const vendorBMixedOrder = vendorBList.body.data.orders.find(
    (order) => order._id === String(mixedOrder._id)
  );

  assert.ok(vendorBMixedOrder);
  assert.equal(vendorBMixedOrder.items.length, 1);
  assert.equal(
    String(vendorBMixedOrder.items[0].vendorId),
    String(vendorB._id)
  );
  assert.equal(vendorBMixedOrder.items[0].commissionRate, 0.2);
  assert.equal(
    vendorBMixedOrder.totals.subtotal,
    50,
    "Vendor B must not see vendor A's line value."
  );

  const adminDetail = await readJson(
    await sendRequest({
      path: `/api/v1/admin/orders/${mixedOrder._id}`,
      user: users.admin,
    })
  );

  assert.equal(adminDetail.response.status, 200);
  assert.equal(adminDetail.body.data.order._id, String(mixedOrder._id));
  assert.equal(adminDetail.body.data.items.length, 2);
  assert.equal(adminDetail.body.data.itemSummary.itemCount, 2);
});

test("item status changes roll the parent order status up deterministically", async () => {
  const itemA = await getOrderItemForVendor(
    mixedOrder._id,
    vendorA._id
  );
  const itemB = await getOrderItemForVendor(
    mixedOrder._id,
    vendorB._id
  );

  const confirmA = await readJson(
    await patchItemStatus(
      users.vendorA,
      mixedOrder._id,
      itemA._id,
      "confirmed"
    )
  );

  assert.equal(confirmA.response.status, 200);
  assert.equal(confirmA.body.data.item.status, "confirmed");
  assert.equal(
    confirmA.body.data.order.status,
    "placed",
    "Vendor B's placed item keeps the parent order placed."
  );

  const processingA = await readJson(
    await patchItemStatus(
      users.vendorA,
      mixedOrder._id,
      itemA._id,
      "processing",
      "Packing vendor A items."
    )
  );

  assert.equal(processingA.response.status, 200);
  assert.equal(processingA.body.data.order.status, "placed");

  const confirmB = await readJson(
    await patchItemStatus(
      users.vendorB,
      mixedOrder._id,
      itemB._id,
      "confirmed"
    )
  );

  assert.equal(confirmB.response.status, 200);
  assert.equal(confirmB.body.data.order.status, "confirmed");

  const processingB = await readJson(
    await patchItemStatus(
      users.vendorB,
      mixedOrder._id,
      itemB._id,
      "processing"
    )
  );

  assert.equal(processingB.response.status, 200);
  assert.equal(processingB.body.data.order.status, "processing");

  const shippedA = await readJson(
    await patchItemStatus(
      users.vendorA,
      mixedOrder._id,
      itemA._id,
      "shipped"
    )
  );

  assert.equal(shippedA.response.status, 200);
  assert.equal(
    shippedA.body.data.order.status,
    "processing",
    "A shipped item must not roll up while a sibling is processing."
  );

  const shippedB = await readJson(
    await patchItemStatus(
      users.vendorB,
      mixedOrder._id,
      itemB._id,
      "shipped"
    )
  );

  assert.equal(shippedB.response.status, 200);
  assert.equal(shippedB.body.data.order.status, "shipped");

  const deliveredA = await readJson(
    await patchItemStatus(
      users.vendorA,
      mixedOrder._id,
      itemA._id,
      "delivered"
    )
  );

  assert.equal(deliveredA.response.status, 200);
  assert.equal(
    deliveredA.body.data.order.status,
    "partially_delivered"
  );
  assert.ok(deliveredA.body.data.item.deliveredAt);

  const repeatedDelivered = await patchItemStatus(
    users.vendorA,
    mixedOrder._id,
    itemA._id,
    "delivered"
  );

  assert.equal(repeatedDelivered.status, 409);

  const adminMovePartial = await sendRequest({
    path: `/api/v1/admin/orders/${mixedOrder._id}/status`,
    method: "PATCH",
    user: users.admin,
    body: {
      status: "delivered",
      note: "Attempted admin rollup.",
    },
  });

  assert.equal(adminMovePartial.status, 409);

  const deliveredB = await readJson(
    await patchItemStatus(
      users.vendorB,
      mixedOrder._id,
      itemB._id,
      "delivered"
    )
  );

  assert.equal(deliveredB.response.status, 200);
  assert.equal(deliveredB.body.data.order.status, "delivered");

  const storedOrder = await Order.findById(mixedOrder._id).lean();

  assert.equal(storedOrder.status, "delivered");
  assert.ok(
    storedOrder.statusHistory.some(
      (entry) => entry.status === "partially_delivered"
    )
  );
});

test("vendors cannot read or mutate another vendor's order items", async () => {
  const vendorADetail = await sendRequest({
    path: `/api/v1/vendor/orders/${singleVendorOrder._id}`,
    user: users.vendorA,
  });

  assert.equal(vendorADetail.status, 404);

  const itemB = await getOrderItemForVendor(
    singleVendorOrder._id,
    vendorB._id
  );

  const vendorACannotReadOrMutate = await patchItemStatus(
    users.vendorA,
    singleVendorOrder._id,
    itemB._id,
    "confirmed"
  );

  assert.equal(vendorACannotReadOrMutate.status, 404);

  const itemA = await getOrderItemForVendor(
    mixedOrder._id,
    vendorA._id
  );

  const vendorBCannotMutateA = await patchItemStatus(
    users.vendorB,
    mixedOrder._id,
    itemA._id,
    "cancelled",
    "Cross-vendor attempt."
  );

  assert.equal(vendorBCannotMutateA.status, 404);

  const unchangedItem = await OrderItem.findById(itemA._id).lean();

  assert.equal(unchangedItem.status, "delivered");
});

test("cancelling one vendor's item restores stock and leaves the other vendor intact", async () => {
  const cancellationOrder = await createOrder("cancellation", [
    {
      productId: productA._id.toString(),
      sku: productA.sku,
      quantity: 1,
    },
    {
      productId: productB._id.toString(),
      sku: productB.sku,
      quantity: 1,
    },
  ]);

  const itemA = await getOrderItemForVendor(
    cancellationOrder._id,
    vendorA._id
  );
  const itemB = await getOrderItemForVendor(
    cancellationOrder._id,
    vendorB._id
  );

  const stockABefore = (await Product.findById(productA._id).lean())
    .stock;
  const stockBBefore = (await Product.findById(productB._id).lean())
    .stock;

  const cancelResponse = await readJson(
    await patchItemStatus(
      users.vendorA,
      cancellationOrder._id,
      itemA._id,
      "cancelled",
      "Vendor cannot fulfill this line."
    )
  );

  assert.equal(cancelResponse.response.status, 200);
  assert.equal(cancelResponse.body.data.item.status, "cancelled");
  assert.ok(cancelResponse.body.data.item.cancelledAt);
  assert.equal(
    cancelResponse.body.data.order.totals.subtotal,
    0,
    "Vendor A has no active lines left in the order."
  );
  assert.equal(
    cancelResponse.body.data.order.totals.cancelledSubtotal,
    100
  );

  const storedParentOrder = await Order.findById(
    cancellationOrder._id
  ).lean();

  assert.equal(
    storedParentOrder.status,
    "placed",
    "The parent order remains placed while vendor B's item is active."
  );
  assert.equal(storedParentOrder.subtotal, 50);
  assert.equal(storedParentOrder.total, 100);
  assert.equal(storedParentOrder.cancelledItemsTotal, 100);

  const stockAAfter = (await Product.findById(productA._id).lean())
    .stock;
  const stockBAfter = (await Product.findById(productB._id).lean())
    .stock;

  assert.equal(stockAAfter, stockABefore + 1);
  assert.equal(
    stockBAfter,
    stockBBefore,
    "Cancelling vendor A's item must not touch vendor B's stock."
  );

  const remainingItem = await OrderItem.findById(itemB._id).lean();

  assert.equal(remainingItem.status, "placed");
  assert.equal(remainingItem.history.length, 1);

  const secondCancellation = await patchItemStatus(
    users.vendorA,
    cancellationOrder._id,
    itemA._id,
    "cancelled",
    "Duplicate cancellation attempt."
  );

  assert.equal(secondCancellation.status, 409);

  const stockStillRestoredOnce = (
    await Product.findById(productA._id).lean()
  ).stock;

  assert.equal(stockStillRestoredOnce, stockAAfter);
});

test("vendor stats expose only the authenticated vendor's figures", async () => {
  const vendorAStats = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/stats?from=2000-01-01&to=2999-12-31",
      user: users.vendorA,
    })
  );

  assert.equal(vendorAStats.response.status, 200);
  assert.equal(vendorAStats.body.data.stats.totals.orders, 2);
  assert.equal(vendorAStats.body.data.stats.totals.items, 2);
  assert.equal(vendorAStats.body.data.stats.totals.gross, 200);
  assert.equal(vendorAStats.body.data.stats.totals.commission, 20);
  assert.equal(vendorAStats.body.data.stats.totals.net, 180);
  assert.equal(
    vendorAStats.body.data.stats.totals.cancelled.items,
    1
  );
  assert.equal(
    vendorAStats.body.data.stats.totals.cancelled.value,
    100
  );
  assert.equal(
    vendorAStats.body.data.stats.totals.delivered.value,
    200
  );

  const vendorBStats = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/stats",
      user: users.vendorB,
    })
  );

  assert.equal(vendorBStats.response.status, 200);
  assert.equal(vendorBStats.body.data.stats.totals.orders, 3);
  assert.equal(vendorBStats.body.data.stats.totals.gross, 150);
  assert.equal(vendorBStats.body.data.stats.totals.commission, 30);
  assert.equal(vendorBStats.body.data.stats.totals.net, 120);
  assert.equal(
    vendorBStats.body.data.stats.totals.cancelled.items,
    0
  );

  const invalidFilter = await sendRequest({
    path: "/api/v1/vendor/stats?status=delivered",
    user: users.vendorA,
  });

  assert.equal(invalidFilter.status, 400);
});

test("admin can advance and cancel individual order items", async () => {
  const adminItemCancelOrder = await createOrder(
    "admin-item-cancel",
    [
      {
        productId: productB._id.toString(),
        sku: productB.sku,
        quantity: 1,
      },
    ]
  );

  const itemB = await getOrderItemForVendor(
    adminItemCancelOrder._id,
    vendorB._id
  );

  const stockBefore = (await Product.findById(productB._id).lean())
    .stock;

  const confirmResponse = await readJson(
    await sendRequest({
      path: `/api/v1/admin/orders/${adminItemCancelOrder._id}/items/${itemB._id}/status`,
      method: "PATCH",
      user: users.admin,
      body: {
        status: "confirmed",
        reason: "Support confirmed the line.",
      },
    })
  );

  assert.equal(confirmResponse.response.status, 200);
  assert.equal(confirmResponse.body.data.order.status, "confirmed");
  assert.equal(confirmResponse.body.data.items.length, 1);

  const cancelWithoutReason = await sendRequest({
    path: `/api/v1/admin/orders/${adminItemCancelOrder._id}/items/${itemB._id}/status`,
    method: "PATCH",
    user: users.admin,
    body: { status: "cancelled" },
  });

  assert.equal(cancelWithoutReason.status, 400);

  const cancelResponse = await readJson(
    await sendRequest({
      path: `/api/v1/admin/orders/${adminItemCancelOrder._id}/items/${itemB._id}/status`,
      method: "PATCH",
      user: users.admin,
      body: {
        status: "cancelled",
        reason: "Support cancelled the line.",
      },
    })
  );

  assert.equal(cancelResponse.response.status, 200);
  assert.equal(
    cancelResponse.body.data.order.status,
    "cancelled"
  );
  assert.equal(cancelResponse.body.data.items[0].status, "cancelled");

  const stockAfter = (await Product.findById(productB._id).lean())
    .stock;

  assert.equal(stockAfter, stockBefore + 1);

  // Admin order-level cancellation still works through the shared engine.
  const orderLevelCancel = await createOrder(
    "admin-order-cancel",
    [
      {
        productId: productB._id.toString(),
        sku: productB.sku,
        quantity: 1,
      },
    ]
  );

  const confirmOrder = await sendRequest({
    path: `/api/v1/admin/orders/${orderLevelCancel._id}/status`,
    method: "PATCH",
    user: users.admin,
    body: {
      status: "confirmed",
      note: "Order confirmed by support.",
    },
  });

  assert.equal(confirmOrder.status, 200);

  const stockBeforeOrderCancel = (
    await Product.findById(productB._id).lean()
  ).stock;

  const cancelOrderResponse = await readJson(
    await sendRequest({
      path: `/api/v1/admin/orders/${orderLevelCancel._id}/cancel`,
      method: "PATCH",
      user: users.admin,
      body: { reason: "Order cancelled by support." },
    })
  );

  assert.equal(cancelOrderResponse.response.status, 200);
  assert.equal(
    cancelOrderResponse.body.data.order.status,
    "cancelled"
  );
  assert.equal(
    cancelOrderResponse.body.data.order.cancelledItemsTotal,
    50
  );

  const stockAfterOrderCancel = (
    await Product.findById(productB._id).lean()
  ).stock;

  assert.equal(stockAfterOrderCancel, stockBeforeOrderCancel + 1);
});

test("racing cancellations restore stock exactly once", async () => {
  const raceOrder = await createOrder("race", [
    {
      productId: productA._id.toString(),
      sku: productA.sku,
      quantity: 2,
    },
  ]);

  const itemA = await getOrderItemForVendor(
    raceOrder._id,
    vendorA._id
  );
  const stockBefore = (await Product.findById(productA._id).lean())
    .stock;

  const [firstResponse, secondResponse] = await Promise.all([
    patchItemStatus(
      users.vendorA,
      raceOrder._id,
      itemA._id,
      "cancelled",
      "Concurrent cancellation one."
    ),
    patchItemStatus(
      users.vendorA,
      raceOrder._id,
      itemA._id,
      "cancelled",
      "Concurrent cancellation two."
    ),
  ]);

  assert.deepEqual(
    [firstResponse.status, secondResponse.status].sort(),
    [200, 409]
  );

  const stockAfter = (await Product.findById(productA._id).lean())
    .stock;

  assert.equal(stockAfter, stockBefore + 2);

  const storedItem = await OrderItem.findById(itemA._id).lean();
  const storedOrder = await Order.findById(raceOrder._id).lean();

  assert.equal(storedItem.status, "cancelled");
  assert.equal(
    storedItem.history.filter(
      (entry) => entry.status === "cancelled"
    ).length,
    1,
    "The winning cancellation must be recorded exactly once."
  );
  assert.equal(storedOrder.status, "cancelled");
});

test("commission rate changes do not rewrite historical item snapshots", async () => {
  const commissionResponse = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendorA._id}/commission`,
      method: "PATCH",
      user: users.superAdmin,
      body: {
        commissionRate: 0.15,
        reason: "Annual marketplace rate review.",
      },
    })
  );

  assert.equal(commissionResponse.response.status, 200);
  assert.equal(
    commissionResponse.body.data.vendor.commissionRate,
    0.15
  );
  assert.equal(
    commissionResponse.body.data.vendor.commissionHistory.length,
    1
  );
  assert.equal(
    commissionResponse.body.data.vendor.commissionHistory[0].rate,
    0.15
  );

  const historicalItem = await OrderItem.findOne({
    orderId: mixedOrder._id,
    vendorId: vendorA._id,
  }).lean();

  assert.equal(
    Number(historicalItem.commissionRate.toString()),
    0.1,
    "Existing order items keep the rate captured at purchase time."
  );

  const adminAttempt = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/commission`,
    method: "PATCH",
    user: users.admin,
    body: { commissionRate: 0.2 },
  });

  assert.equal(adminAttempt.status, 403);

  const invalidRate = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/commission`,
    method: "PATCH",
    user: users.superAdmin,
    body: { commissionRate: 1.5 },
  });

  assert.equal(invalidRate.status, 400);

  const cleared = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendorA._id}/commission`,
      method: "PATCH",
      user: users.superAdmin,
      body: {
        commissionRate: null,
        reason: "Inherit category and platform rates.",
      },
    })
  );

  assert.equal(cleared.response.status, 200);
  assert.equal(cleared.body.data.vendor.commissionRate, null);
  assert.equal(
    cleared.body.data.vendor.commissionHistory.length,
    2
  );
  assert.equal(
    cleared.body.data.vendor.commissionHistory[1].rate,
    null
  );
  assert.equal(
    cleared.body.data.vendor.commissionHistory[1].previousRate,
    0.15
  );
});

test("category commission changes are super-admin only, validated and audited", async () => {
  const category = await Category.create({
    name: `Commission Category ${suffix}`,
    slug: `commission-category-${suffix}`,
    description: "Category commission integration test.",
  });

  createdCategoryIds.push(category._id);

  const adminAttempt = await sendRequest({
    path: `/api/v1/admin/categories/${category._id}/commission`,
    method: "PATCH",
    user: users.admin,
    body: { commissionRate: 0.12, reason: "Admin cannot set rates." },
  });

  assert.equal(adminAttempt.status, 403);

  const invalidRate = await sendRequest({
    path: `/api/v1/admin/categories/${category._id}/commission`,
    method: "PATCH",
    user: users.superAdmin,
    body: { commissionRate: 1.5 },
  });

  assert.equal(invalidRate.status, 400);

  const unknownField = await sendRequest({
    path: `/api/v1/admin/categories/${category._id}/commission`,
    method: "PATCH",
    user: users.superAdmin,
    body: { commissionRate: 0.12, extra: "nope" },
  });

  assert.equal(unknownField.status, 400);

  const updated = await readJson(
    await sendRequest({
      path: `/api/v1/admin/categories/${category._id}/commission`,
      method: "PATCH",
      user: users.superAdmin,
      body: {
        commissionRate: 0.12,
        reason: "Category-level rate approval.",
      },
    })
  );

  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.data.category.commissionRate, 0.12);

  const auditEvent = await AuditEvent.findOne({
    action: "category.commission.updated",
    entityType: "Category",
    entityId: category._id,
  }).lean();

  assert.ok(auditEvent, "Category commission changes must be audited.");
  assert.equal(
    auditEvent.actorId.toString(),
    users.superAdmin._id.toString()
  );
  assert.equal(auditEvent.before.commissionRate, null);
  assert.equal(auditEvent.after.commissionRate, 0.12);
  assert.equal(auditEvent.reason, "Category-level rate approval.");

  const publicCategories = await readJson(
    await sendRequest({ path: "/api/v1/categories" })
  );

  assert.equal(publicCategories.response.status, 200);
  assert.ok(
    publicCategories.body.data.categories.every(
      (item) => item.commissionRate === undefined
    ),
    "Public category lists must not expose commission rates."
  );
});

test("order items resolve vendor, category and platform commission precedence", async () => {
  const category = await Category.create({
    name: `Precedence Category ${suffix}`,
    slug: `precedence-category-${suffix}`,
    description: "Commission precedence integration test.",
    commissionRate: mongoose.Types.Decimal128.fromString("0.12"),
  });

  createdCategoryIds.push(category._id);

  const inheritedOwner = await createUser(
    "customer",
    "inherited-vendor-owner"
  );
  const inheritedVendor = await Vendor.create({
    businessName: `Inherited Commission Vendor ${suffix}`,
    slug: `inherited-vendor-${suffix}`,
    ownerId: inheritedOwner._id,
    status: "approved",
  });

  createdVendorIds.push(inheritedVendor._id);

  inheritedOwner.role = "vendor";
  inheritedOwner.vendorId = inheritedVendor._id;
  await inheritedOwner.save();

  const overrideOwner = await createUser(
    "customer",
    "override-vendor-owner"
  );
  const overrideVendor = await Vendor.create({
    businessName: `Override Commission Vendor ${suffix}`,
    slug: `override-vendor-${suffix}`,
    ownerId: overrideOwner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString("0.30"),
  });

  createdVendorIds.push(overrideVendor._id);

  const categoryProduct = await createProduct(
    inheritedVendor,
    "cat",
    100,
    { categoryId: category._id }
  );
  const defaultProduct = await createProduct(
    inheritedVendor,
    "default",
    80
  );
  const vendorOverrideProduct = await createProduct(
    overrideVendor,
    "override",
    60,
    { categoryId: category._id }
  );

  const order = await createOrder("commission-precedence", [
    {
      productId: categoryProduct._id.toString(),
      sku: categoryProduct.sku,
      quantity: 2,
    },
    {
      productId: defaultProduct._id.toString(),
      sku: defaultProduct.sku,
      quantity: 1,
    },
    {
      productId: vendorOverrideProduct._id.toString(),
      sku: vendorOverrideProduct.sku,
      quantity: 1,
    },
  ]);

  const storedItems = await OrderItem.find({
    orderId: order._id,
  }).lean();

  const categoryItem = storedItems.find(
    (item) =>
      item.productId.toString() === categoryProduct._id.toString()
  );
  const defaultItem = storedItems.find(
    (item) =>
      item.productId.toString() === defaultProduct._id.toString()
  );
  const vendorItem = storedItems.find(
    (item) =>
      item.productId.toString() === vendorOverrideProduct._id.toString()
  );

  assert.equal(
    Number(categoryItem.commissionRate.toString()),
    0.12
  );
  assert.equal(categoryItem.commissionSource, "category");
  assert.equal(
    Number(defaultItem.commissionRate.toString()),
    0.1
  );
  assert.equal(defaultItem.commissionSource, "platform_default");
  assert.equal(
    Number(vendorItem.commissionRate.toString()),
    0.3
  );
  assert.equal(vendorItem.commissionSource, "vendor");

  for (const status of [
    "confirmed",
    "processing",
    "shipped",
    "delivered",
  ]) {
    const response = await patchItemStatus(
      inheritedOwner,
      order._id,
      categoryItem._id,
      status
    );

    assert.equal(response.status, 200);
  }

  const ledgerEntry = await VendorLedger.findOne({
    orderItemId: categoryItem._id,
    entryType: "sale",
  }).lean();

  assert.ok(ledgerEntry, "Delivered item must accrue a ledger entry.");
  assert.equal(Number(ledgerEntry.gross), 200);
  assert.equal(Number(ledgerEntry.commission), 24);
  assert.equal(Number(ledgerEntry.net), 176);
  assert.equal(
    Number(ledgerEntry.commissionRate.toString()),
    0.12
  );
});
