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

// The self-service namespace is read once when the app is first imported.
// Set the rollout flag before the dynamic import in `before`.
process.env.FEATURE_VENDOR_SELF_SERVICE = "true";

const DATABASE_NAME = "nexamart_integration_test";
const ACCESS_COOKIE_NAME = "nexamart_access_token";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdUserIds = [];
const createdVendorIds = [];

const users = {};
let approvedVendor;
let suspendedVendor;
let app;
let server;
let baseUrl;

const createUser = async (role, label) => {
  const user = await User.create({
    fullName: `Vendor API ${label}`,
    email: `vendor-api-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "Integration-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  return user;
};

const createVendor = async (owner, status, label) => {
  const vendor = await Vendor.create({
    businessName: `Vendor API ${label} Store`,
    slug: `vendor-api-${label}-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status,
    payoutAccount: {
      method: "bank_transfer",
      accountTitle: `Vendor API ${label} Store`,
      providerName: "Integration Bank",
      accountNumberEncrypted: "v1:integration:test:payload",
      accountNumberLast4: "0000",
      verificationStatus: "unverified",
    },
  });

  createdVendorIds.push(vendor._id);

  return vendor;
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
    "Unsafe database target. Vendor API tests require the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(
    mongoose.connection.db.databaseName,
    DATABASE_NAME
  );

  const [customer, admin, vendorOwner, suspendedOwner] =
    await Promise.all([
      createUser("customer", "customer"),
      createUser("admin", "admin"),
      createUser("customer", "approved-owner"),
      createUser("customer", "suspended-owner"),
    ]);

  approvedVendor = await createVendor(
    vendorOwner,
    "approved",
    "approved"
  );

  suspendedVendor = await createVendor(
    suspendedOwner,
    "suspended",
    "suspended"
  );

  vendorOwner.role = "vendor";
  vendorOwner.vendorId = approvedVendor._id;
  await vendorOwner.save();

  suspendedOwner.role = "vendor";
  suspendedOwner.vendorId = suspendedVendor._id;
  await suspendedOwner.save();

  users.customer = customer;
  users.admin = admin;
  users.vendor = vendorOwner;
  users.suspendedVendor = suspendedOwner;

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
      await Product.deleteMany({
        vendorId: { $in: createdVendorIds },
      });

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

test("only approved vendors can access the self-service namespace", async () => {
  const customerResponse = await sendRequest({
    path: "/api/v1/vendor/profile",
    user: users.customer,
  });

  assert.equal(customerResponse.status, 403);

  const suspendedResponse = await sendRequest({
    path: "/api/v1/vendor/profile",
    user: users.suspendedVendor,
  });

  assert.equal(suspendedResponse.status, 403);

  const vendorResponse = await sendRequest({
    path: "/api/v1/vendor/profile",
    user: users.vendor,
  });

  assert.equal(vendorResponse.status, 200);

  const vendorBody = await vendorResponse.json();

  assert.equal(
    vendorBody.data.vendor._id,
    approvedVendor._id.toString()
  );
  assert.equal(vendorBody.data.vendor.commissionRate, null);
  assert.equal(vendorBody.data.vendor.payoutAccount, undefined);
});

test("vendor can update the profile and create a pending product", async () => {
  const profileResponse = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/profile",
      method: "PATCH",
      user: users.vendor,
      body: { businessName: "Updated Vendor API Store" },
    })
  );

  assert.equal(profileResponse.response.status, 200);
  assert.equal(
    profileResponse.body.data.vendor.businessName,
    "Updated Vendor API Store"
  );

  const productName = `HTTP Vendor Product ${new mongoose.Types.ObjectId()}`;

  const createResponse = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/products",
      method: "POST",
      user: users.vendor,
      body: {
        sku: `HTTP-SKU-${new mongoose.Types.ObjectId()}`,
        name: productName,
        category: "Integration Category",
        image: "https://cdn.example.com/products/http-vendor.jpg",
        images: [
          {
            url: "https://cdn.example.com/products/http-vendor.jpg",
            publicId: "nexamart/products/http-vendor",
          },
        ],
        price: 4500,
        description:
          "A product created through the vendor self-service HTTP API.",
        stock: 10,
      },
    })
  );

  assert.equal(createResponse.response.status, 201);
  assert.equal(
    createResponse.body.data.product.approvalStatus,
    "pending"
  );
  assert.equal(
    createResponse.body.data.product.vendorId,
    approvedVendor._id.toString()
  );

  const publicResponse = await sendRequest({
    path: `/api/v1/products/${createResponse.body.data.product.slug}`,
  });

  assert.equal(
    publicResponse.status,
    404,
    "A pending product must not be publicly visible."
  );
});

test("admin approval makes the product public and controls revisions", async () => {
  const product = await Product.findOne({
    vendorId: approvedVendor._id,
  }).lean();

  assert.ok(product, "The pending product must exist.");

  const pendingListPath = `/api/v1/admin/products?approvalStatus=pending&search=${encodeURIComponent(product.name)}`;
  const pendingBeforeApproval = await readJson(
    await sendRequest({
      path: pendingListPath,
      user: users.admin,
    })
  );

  assert.equal(pendingBeforeApproval.response.status, 200);
  assert.ok(
    pendingBeforeApproval.body.data.products.some(
      (entry) => entry._id === product._id.toString()
    ),
    "Initial pending products must appear in the awaiting approval filter."
  );

  const approvalResponse = await readJson(
    await sendRequest({
      path: `/api/v1/admin/products/${product._id}/approval`,
      method: "PATCH",
      user: users.admin,
      body: {
        status: "approved",
        reason: "HTTP integration approval.",
      },
    })
  );

  assert.equal(approvalResponse.response.status, 200);
  assert.equal(
    approvalResponse.body.data.product.approvalStatus,
    "approved"
  );

  const publicResponse = await sendRequest({
    path: `/api/v1/products/${product.slug}`,
  });

  assert.equal(publicResponse.status, 200);

  const revisedName = `HTTP Vendor Product Revised ${new mongoose.Types.ObjectId()}`;

  const revisionResponse = await readJson(
    await sendRequest({
      path: `/api/v1/vendor/products/${product._id}`,
      method: "PATCH",
      user: users.vendor,
      body: {
        name: revisedName,
        description:
          "Revised product copy submitted for a second review.",
      },
    })
  );

  assert.equal(revisionResponse.response.status, 200);
  assert.equal(
    revisionResponse.body.data.requiresApproval,
    true
  );
  assert.equal(
    revisionResponse.body.data.product.name,
    product.name,
    "The live product name must not change before approval."
  );

  const pendingRevisionList = await readJson(
    await sendRequest({
      path: pendingListPath,
      user: users.admin,
    })
  );

  assert.equal(pendingRevisionList.response.status, 200);
  assert.ok(
    pendingRevisionList.body.data.products.some(
      (entry) =>
        entry._id === product._id.toString() &&
        entry.approvalStatus === "approved" &&
        entry.pendingRevision?.status === "pending"
    ),
    "Approved products with a pending revision must appear in the awaiting approval filter."
  );

  const revisionApproval = await readJson(
    await sendRequest({
      path: `/api/v1/admin/products/${product._id}/approval`,
      method: "PATCH",
      user: users.admin,
      body: {
        status: "approved",
        reason: "Revised content approved.",
      },
    })
  );

  assert.equal(revisionApproval.response.status, 200);
  assert.equal(
    revisionApproval.body.data.product.name,
    revisedName
  );
  assert.equal(
    revisionApproval.body.data.product.pendingRevision,
    null
  );

  const pendingAfterRevisionApproval = await readJson(
    await sendRequest({
      path: pendingListPath,
      user: users.admin,
    })
  );

  assert.equal(pendingAfterRevisionApproval.response.status, 200);
  assert.equal(
    pendingAfterRevisionApproval.body.data.products.some(
      (entry) => entry._id === product._id.toString()
    ),
    false,
    "Approved products without pending revisions must leave the awaiting approval filter."
  );

  const oldSlugResponse = await sendRequest({
    path: `/api/v1/products/${product.slug}`,
  });

  assert.equal(oldSlugResponse.status, 404);

  const newSlugResponse = await sendRequest({
    path: `/api/v1/products/${revisionApproval.body.data.product.slug}`,
  });

  assert.equal(newSlugResponse.status, 200);

  const deleteResponse = await sendRequest({
    path: `/api/v1/vendor/products/${product._id}`,
    method: "DELETE",
    user: users.vendor,
  });

  assert.equal(deleteResponse.status, 200);

  const deletedPublicResponse = await sendRequest({
    path: `/api/v1/products/${revisionApproval.body.data.product.slug}`,
  });

  assert.equal(deletedPublicResponse.status, 404);
});
