
import "dotenv/config";

import assert from "node:assert/strict";
import {
  after,
  before,
  test,
} from "node:test";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

// The self-service namespace is read once when the app is first imported.
process.env.FEATURE_VENDOR_SELF_SERVICE = "true";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import Product from "../../src/models/product/Product.model.js";
import ShippingZone from "../../src/models/shipping/ShippingZone.model.js";
import Order from "../../src/models/order/Order.model.js";
import OrderItem from "../../src/models/order/OrderItem.model.js";
import orderService from "../../src/services/order/order.service.js";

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
const createdShippingZoneIds = [];
let server;
let baseUrl;

const customerPayload = {
  fullName: "Stage Four Customer",
  email: `stage-four-customer-${suffix}@nexamart.test`,
  phone: `03${String(Date.now()).slice(-9)}`,
  addressLine1: "12 Settlement Avenue",
  addressLine2: "",
  city: `Settlement City ${suffix}`,
  province: "Settlement Province",
  area: `Settlement Area ${suffix}`,
  postalCode: "54000",
};

const createUser = async (role, label, vendorId = null) => {
  const user = await User.create({
    fullName: `Stage Four ${label}`,
    email: `stage-four-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "StageFour-Test-Password-2026!",
    role,
    vendorId,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  return user;
};

const createVendor = async (owner, label, commissionRate = "0.10") => {
  const vendor = await Vendor.create({
    businessName: `Stage Four ${label} Store`,
    slug: `stage-four-${label}-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString(commissionRate),
    payoutAccount: {
      method: "bank_transfer",
      accountTitle: `Stage Four ${label} Store`,
      providerName: "Integration Bank",
      accountNumberEncrypted: "v1:integration:test:payload",
      accountNumberLast4: "0000",
      verificationStatus: "verified",
      verifiedAt: new Date(),
    },
  });

  createdVendorIds.push(vendor._id);

  return vendor;
};

const createProduct = async (vendor, label, price) => {
  const product = await Product.create({
    sku: `STAGE4-${label}-${new mongoose.Types.ObjectId()}`,
    slug: `stage-four-${label}-${new mongoose.Types.ObjectId()}`,
    vendorId: vendor._id,
    approvalStatus: "approved",
    name: `Stage Four ${label} Product`,
    category: "Integration Category",
    image: `https://cdn.example.com/products/stage-four-${label}.jpg`,
    price,
    description:
      "A product used by the Stage 4 ledger and payout integration tests.",
    stock: 10,
    isActive: true,
  });

  createdProductIds.push(product._id);

  return product;
};

const createShippingZone = async () => {
  const zone = await ShippingZone.create({
    name: `Stage Four Zone ${suffix}`,
    city: customerPayload.city,
    province: customerPayload.province,
    area: customerPayload.area,
    deliveryFee: 100,
    isActive: true,
  });

  createdShippingZoneIds.push(zone._id);

  return zone;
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
  const response = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);

  assert.equal(response.status, 200);

  const cookies = response.headers.getSetCookie();

  assert.ok(
    cookies.length >= 2,
    "CSRF session and token cookies must be issued."
  );

  const cookiePairs = cookies.map((cookie) => cookie.split(";")[0]);

  const sessionCookie = cookiePairs.find((cookie) =>
    cookie.startsWith(`${CSRF_SESSION_COOKIE}=`)
  );

  const tokenCookie = cookiePairs.find((cookie) =>
    cookie.startsWith(`${CSRF_TOKEN_COOKIE}=`)
  );

  assert.ok(sessionCookie, "CSRF session cookie is missing.");
  assert.ok(tokenCookie, "CSRF token cookie is missing.");

  const body = await response.json();

  assert.ok(body.data?.csrfToken, "CSRF response token is missing.");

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
  extraHeaders = {},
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
      ...extraHeaders,
      ...(cookies.length > 0 ? { Cookie: cookies.join("; ") } : {}),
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
      email: `stage-four-order-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    },
    items,
    deliveryMethod: "standard",
    paymentMethod: "cod",
    userId: users.customer._id,
    idempotencyKey: `stage-four-${label}-${new mongoose.Types.ObjectId()}`,
  });

  createdOrderIds.push(result.order._id);

  return result.order;
};

const patchItemStatus = (user, orderId, itemId, status, reason) =>
  sendRequest({
    path: `/api/v1/vendor/orders/${orderId}/items/${itemId}/status`,
    method: "PATCH",
    user,
    body: { status, ...(reason ? { reason } : {}) },
  });

// Items advance one lifecycle stage at a time, so delivery from `placed`
// requires the intermediate transitions.
const deliverItem = async (user, orderId, itemId) => {
  for (const status of [
    "confirmed",
    "processing",
    "shipped",
    "delivered",
  ]) {
    const response = await patchItemStatus(
      user,
      orderId,
      itemId,
      status
    );

    assert.equal(
      response.status,
      200,
      `Failed to move item to ${status}: ${await response.text()}`
    );
  }
};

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
    "Unsafe database target. Ledger tests require the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(
    mongoose.connection.db.databaseName,
    DATABASE_NAME
  );

  const { default: loadedApp } = await import("../../src/app.js");

  await new Promise((resolve, reject) => {
    server = loadedApp.listen(0, "127.0.0.1");

    server.once("listening", resolve);
    server.once("error", reject);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;

  users.customer = await createUser("customer", "Customer");
  users.vendorA = await createUser("customer", "Vendor A Owner");
  users.vendorB = await createUser("customer", "Vendor B Owner");
  users.superAdmin = await createUser("super_admin", "Super Admin");

  vendorA = await createVendor(users.vendorA, "A", "0.10");
  vendorB = await createVendor(users.vendorB, "B", "0.15");

  await User.updateOne(
    { _id: users.vendorA._id },
    { $set: { role: "vendor", vendorId: vendorA._id } }
  );
  await User.updateOne(
    { _id: users.vendorB._id },
    { $set: { role: "vendor", vendorId: vendorB._id } }
  );

  await createShippingZone();
  productA = await createProduct(vendorA, "A", 1000);
  productB = await createProduct(vendorB, "B", 2000);
});

after(async () => {
  try {
    await Promise.all(
      createdOrderIds.map((id) => Order.deleteOne({ _id: id }))
    );
    await Promise.all(
      createdProductIds.map((id) => Product.deleteOne({ _id: id }))
    );
    await Promise.all(
      createdVendorIds.map((id) => Vendor.deleteOne({ _id: id }))
    );
    await Promise.all(
      createdUserIds.map((id) => User.deleteOne({ _id: id }))
    );
    await Promise.all(
      createdShippingZoneIds.map((id) => ShippingZone.deleteOne({ _id: id }))
    );
    await VendorLedger.deleteMany({
      vendorId: { $in: createdVendorIds },
    });
    await VendorPayout.deleteMany({
      vendorId: { $in: createdVendorIds },
    });
    await AuditEvent.deleteMany({
      actorId: { $in: createdUserIds },
    });
  } finally {
    await mongoose.disconnect();
    if (server) {
      server.close();
    }
  }
});

test("delivering a vendor item accrues a sale ledger entry", async () => {
  const order = await createOrder("ledger-a", [
    {
      productId: productA._id.toString(),
      sku: productA.sku,
      quantity: 2,
    },
  ]);

  const item = await OrderItem.findOne({
    orderId: order._id,
    vendorId: vendorA._id,
  }).lean();

  assert.ok(item, "Vendor A order item must exist.");

  await deliverItem(users.vendorA, order._id, item._id);

  const deliveredItem = await OrderItem.findOne({
    _id: item._id,
  }).lean();

  assert.equal(deliveredItem.status, "delivered");

  const ledgerEntry = await VendorLedger.findOne({
    orderItemId: item._id,
    entryType: "sale",
  }).lean();

  assert.ok(ledgerEntry, "A sale ledger entry must be created on delivery.");
  assert.equal(ledgerEntry.vendorId.toString(), vendorA._id.toString());
  assert.equal(ledgerEntry.entryType, "sale");
});

test("vendor can only see its own ledger entries", async () => {
  const order = await createOrder("ledger-b", [
    {
      productId: productB._id.toString(),
      sku: productB.sku,
      quantity: 1,
    },
  ]);

  const itemB = await OrderItem.findOne({
    orderId: order._id,
    vendorId: vendorB._id,
  }).lean();

  assert.ok(itemB, "Vendor B order item must exist.");

  await deliverItem(users.vendorB, order._id, itemB._id);

  const response = await sendRequest({
    path: `/api/v1/vendor/ledger`,
    method: "GET",
    user: users.vendorA,
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 200);
  assert.ok(
    body.data.entries.every(
      (entry) => String(entry.vendorId) === vendorA._id.toString()
    ),
    "Vendor A must not see Vendor B's ledger entries."
  );
});

test("vendor payouts list is initially empty and returns balances", async () => {
  const response = await sendRequest({
    path: `/api/v1/vendor/payouts`,
    method: "GET",
    user: users.vendorA,
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 200);
  assert.equal(body.data.payouts.length, 0);
  assert.ok(body.data.balances);
  assert.equal(body.data.balances.currency, "PKR");
});

// Delivered items only become payable after the return window. Payout tests
// therefore seed an already-available sale entry so they do not depend on the
// configured window. Accrual behaviour is covered by the delivery test above.
const seedAvailableSaleEntry = async (vendorId, net) => {
  const entry = await VendorLedger.create({
    vendorId,
    orderId: new mongoose.Types.ObjectId(),
    orderItemId: new mongoose.Types.ObjectId(),
    entryType: "sale",
    currency: "PKR",
    gross: net,
    commission: 0,
    net,
    commissionRate: mongoose.Types.Decimal128.fromString("0"),
    availableAt: new Date(),
    eventKey: `seed-sale-${new mongoose.Types.ObjectId()}`,
    description: "Seeded available sale entry for payout tests.",
  });

  return entry;
};

test("super-admin can record a payout within available balance", async () => {
  await seedAvailableSaleEntry(vendorA._id, 1000);

  const idempotencyKey = `stage-four-payout-${new mongoose.Types.ObjectId()}`;

  const response = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/payouts`,
    method: "POST",
    user: users.superAdmin,
    extraHeaders: { "Idempotency-Key": idempotencyKey },
    body: {
      amount: 500,
      method: "bank_transfer",
      externalReference: `TXN-${suffix}`,
      note: "Stage four test payout.",
    },
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 201);

  assert.ok(body.data.payout);
  assert.equal(body.data.payout.vendorId.toString(), vendorA._id.toString());
  assert.equal(body.data.payout.method, "bank_transfer");

  const payout = await VendorPayout.findOne({
    vendorId: vendorA._id,
    idempotencyKey,
  }).lean();

  assert.ok(payout, "Payout must be recorded with the idempotency key.");
  assert.equal(payout.amount, 500);
});

test("repeating the same idempotency key replays the original payout", async () => {
  await seedAvailableSaleEntry(vendorA._id, 1000);

  const idempotencyKey = `stage-four-payout-replay-${new mongoose.Types.ObjectId()}`;

  const body = {
    amount: 100,
    method: "easypaisa",
    externalReference: `TXN-REPLAY-${suffix}`,
    note: "Replay test payout.",
  };

  const first = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/payouts`,
    method: "POST",
    user: users.superAdmin,
    extraHeaders: { "Idempotency-Key": idempotencyKey },
    body,
  });

  const firstRead = await readJson(first);

  assert.equal(firstRead.response.status, 201);

  const second = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/payouts`,
    method: "POST",
    user: users.superAdmin,
    extraHeaders: { "Idempotency-Key": idempotencyKey },
    body,
  });

  const secondRead = await readJson(second);

  assert.equal(secondRead.response.status, 200);
  assert.equal(secondRead.body.data.replayed, true);

  const count = await VendorPayout.countDocuments({
    vendorId: vendorA._id,
    idempotencyKey,
  });

  assert.equal(count, 1, "Idempotent replay must not create a duplicate payout.");
});

test("payout exceeding available balance is rejected with 409", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/payouts`,
    method: "POST",
    user: users.superAdmin,
    extraHeaders: {
      "Idempotency-Key": `stage-four-payout-over-${new mongoose.Types.ObjectId()}`,
    },
    body: {
      amount: 999999999,
      method: "bank_transfer",
      externalReference: `TXN-OVER-${suffix}`,
      note: "Over-balance test.",
    },
  });

  assert.equal(response.status, 409, await response.text());
});

test("non-super-admin cannot record a payout", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/payouts`,
    method: "POST",
    user: users.customer,
    extraHeaders: {
      "Idempotency-Key": `stage-four-payout-forbidden-${new mongoose.Types.ObjectId()}`,
    },
    body: {
      amount: 100,
      method: "bank_transfer",
      externalReference: `TXN-FORBIDDEN-${suffix}`,
      note: "Forbidden test.",
    },
  });

  assert.equal(response.status, 403, await response.text());
});

let users = {};
let vendorA;
let vendorB;
let productA;
let productB;
