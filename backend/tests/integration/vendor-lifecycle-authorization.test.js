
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

const DATABASE_NAME = "nexamart_integration_test";
const ACCESS_COOKIE_NAME = "nexamart_access_token";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdUserIds = [];
const createdVendorIds = [];

const users = {};
let targetVendor;
let app;
let server;
let baseUrl;

const createUser = async (role, label) => {
  const user = await User.create({
    fullName: `Integration ${label}`,
    email: `integration-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "Integration-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  return user;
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

const sendStatusUpdate = async ({
  user,
  vendorId,
  status = "approved",
  reason = "Integration authorization verification.",
}) => {
  const csrf = await getCsrfCredentials();

  const cookies = [...csrf.cookies];

  if (user) {
    cookies.push(
      `${ACCESS_COOKIE_NAME}=${createAccessToken(user._id)}`
    );
  }

  return fetch(
    `${baseUrl}/api/v1/admin/vendors/${vendorId}/status`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf.csrfToken,
        Cookie: cookies.join("; "),
      },
      body: JSON.stringify({
        status,
        reason,
      }),
    }
  );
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
    "Unsafe database target. Authorization tests require the dedicated integration database."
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
    vendorOwner,
  ] = await Promise.all([
    createUser("customer", "customer"),
    createUser("admin", "admin"),
    createUser("super_admin", "super-admin"),
    createUser("customer", "vendor-owner"),
  ]);

  users.customer = customer;
  users.admin = admin;
  users.superAdmin = superAdmin;

  targetVendor = await Vendor.create({
    businessName: "Authorization Integration Vendor",
    slug: `authorization-vendor-${new mongoose.Types.ObjectId()}`,
    ownerId: vendorOwner._id,
    status: "pending",
  });

  createdVendorIds.push(targetVendor._id);

  vendorOwner.role = "vendor";
  vendorOwner.vendorId = targetVendor._id;
  await vendorOwner.save();

  users.vendor = vendorOwner;

  const { default: loadedApp } = await import(
    "../../src/app.js"
  );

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
    if (createdVendorIds.length > 0) {
      await Vendor.deleteMany({
        _id: { $in: createdVendorIds },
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

test("unauthenticated request receives 401", async () => {
  const response = await sendStatusUpdate({
    user: null,
    vendorId: targetVendor._id,
  });

  assert.equal(response.status, 401);

  const body = await response.json();

  assert.equal(body.success, false);
});

test("customer cannot update vendor status", async () => {
  const response = await sendStatusUpdate({
    user: users.customer,
    vendorId: targetVendor._id,
  });

  assert.equal(response.status, 403);
});

test("vendor cannot update vendor status", async () => {
  const response = await sendStatusUpdate({
    user: users.vendor,
    vendorId: targetVendor._id,
  });

  assert.equal(response.status, 403);
});

test("existing admin cannot update vendor status", async () => {
  const response = await sendStatusUpdate({
    user: users.admin,
    vendorId: targetVendor._id,
  });

  assert.equal(response.status, 403);
});

test("super-admin can approve a pending vendor", async () => {
  const response = await sendStatusUpdate({
    user: users.superAdmin,
    vendorId: targetVendor._id,
  });

  assert.equal(response.status, 200);

  const persistedVendor = await Vendor.findById(
    targetVendor._id
  );

  assert.equal(persistedVendor.status, "approved");
  assert.equal(persistedVendor.statusHistory.length, 1);
  assert.equal(
    persistedVendor.statusHistory[0].changedBy.toString(),
    users.superAdmin._id.toString()
  );
});

test("super-admin receives 400 for an invalid vendor ID", async () => {
  const response = await sendStatusUpdate({
    user: users.superAdmin,
    vendorId: "invalid-vendor-id",
  });

  assert.equal(response.status, 400);
});
