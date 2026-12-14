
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
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import Product from "../../src/models/product/Product.model.js";
import ShippingZone from "../../src/models/shipping/ShippingZone.model.js";
import Order from "../../src/models/order/Order.model.js";

const DATABASE_NAME = "nexamart_integration_test";
const ACCESS_COOKIE_NAME = "nexamart_access_token";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;
const suffix = new mongoose.Types.ObjectId().toString();

const createdUserIds = [];
const createdVendorIds = [];
const createdProductIds = [];
const createdShippingZoneIds = [];
const createdOrderIds = [];
let server;
let baseUrl;

const createUser = async (role, label) => {
  const user = await User.create({
    fullName: `Admin Vendor ${label}`,
    email: `admin-vendor-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "AdminVendor-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  return user;
};

const createVendor = async (owner, label, commissionRate = "0.10") => {
  const vendor = await Vendor.create({
    businessName: `Admin Vendor ${label} Store`,
    slug: `admin-vendor-${label}-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString(commissionRate),
  });

  createdVendorIds.push(vendor._id);

  return vendor;
};

const createProduct = async (vendor, label, price) => {
  const product = await Product.create({
    sku: `ADMV-${label}-${new mongoose.Types.ObjectId()}`,
    slug: `admin-vendor-${label}-${new mongoose.Types.ObjectId()}`,
    vendorId: vendor._id,
    approvalStatus: "approved",
    name: `Admin Vendor ${label} Product`,
    category: "Admin Category",
    image: `https://cdn.example.com/products/admin-vendor-${label}.jpg`,
    price,
    description: "A product used by the admin vendor integration tests.",
    stock: 10,
    isActive: true,
  });

  createdProductIds.push(product._id);

  return product;
};

const createShippingZone = async () => {
  const zone = await ShippingZone.create({
    name: `Admin Vendor Zone ${suffix}`,
    city: `Admin City ${suffix}`,
    province: "Admin Province",
    area: `Admin Area ${suffix}`,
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
    "Unsafe database target. Admin vendor tests require the dedicated integration database."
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

  users.admin = await createUser("admin", "Admin");
  users.superAdmin = await createUser("super_admin", "Super Admin");
  users.customer = await createUser("customer", "Customer");

  vendorA = await createVendor(users.admin, "A", "0.10");
  vendorB = await createVendor(users.superAdmin, "B", "0.15");

  shippingZone = await createShippingZone();
  productA = await createProduct(vendorA, "A", 1000);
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

test("admin can list vendors with pagination", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors?status=approved&limit=5`,
    method: "GET",
    user: users.admin,
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(body.data.vendors));
  assert.ok(body.data.vendors.length > 0);
  assert.ok(body.data.pagination);
  assert.equal(body.data.pagination.limit, 5);

  for (const vendor of body.data.vendors) {
    assert.ok(vendor._id);
    assert.ok(vendor.businessName);
    assert.ok(vendor.slug);
    assert.equal(typeof vendor.commissionRate, "number");
    assert.ok(!vendor.payoutAccount, "Payout account must not be exposed.");
  }
});

test("admin can see a vendor detail with balances", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}`,
    method: "GET",
    user: users.admin,
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 200);
  assert.equal(body.data._id.toString(), vendorA._id.toString());
  assert.equal(body.data.businessName, vendorA.businessName);
  assert.ok(body.data.balances);
  assert.equal(body.data.balances.currency, "PKR");
  assert.ok(!body.data.payoutAccount, "Payout account must be hidden.");
});

test("admin can see a vendor's ledger entries", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorA._id}/ledger`,
    method: "GET",
    user: users.admin,
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(body.data.entries));
  assert.ok(body.data.balances);
  assert.ok(body.data.pagination);
});

test("admin cannot see another vendor's ledger is not a thing — admin sees all", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors/${vendorB._id}/ledger`,
    method: "GET",
    user: users.admin,
  });

  assert.equal(response.status, 200, await response.text());
});

test("customer cannot access admin vendor list", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/vendors`,
    method: "GET",
    user: users.customer,
  });

  assert.equal(response.status, 403, await response.text());
});

test("admin can list all payouts", async () => {
  const response = await sendRequest({
    path: `/api/v1/admin/payouts`,
    method: "GET",
    user: users.admin,
  });

  const { body } = await readJson(response);

  assert.equal(response.status, 200);

  assert.ok(Array.isArray(body.data.payouts));
  assert.ok(body.data.pagination);
  assert.equal(typeof body.data.pagination.total, "number");
});

let users = {};
let vendorA;
let vendorB;
let productA;
let shippingZone;
