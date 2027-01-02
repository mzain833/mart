import "dotenv/config";

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

process.env.FEATURE_VENDOR_SELF_SERVICE = "true";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import emailService from "../../src/services/email/email.service.js";
import { decryptPayoutValue } from "../../src/utils/payoutCrypto.js";

const DATABASE_NAME = "nexamart_integration_test";
const ACCESS_COOKIE_NAME = "nexamart_access_token";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";
const TEST_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const MIGRATION_KEY = "2026-12-vendor-payout-account-encryption";

process.env.PAYOUT_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;
const suffix = new mongoose.Types.ObjectId().toString();
const execFileAsync = promisify(execFile);
const backendRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.."
);

const NOTIFICATION_ENV_KEYS = [
  "NODE_TEST_CONTEXT",
  "VENDOR_NOTIFICATIONS_ENABLED",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_APP_PASSWORD",
];
const originalEnv = {};
const originalEmailSender =
  emailService.sendVendorPayoutAccountUpdatedEmail;
const sentPayoutAccountEmails = [];

const createdUserIds = [];
const createdVendorIds = [];
const createdPayoutIds = [];

const users = {};
let vendor;
let server;
let baseUrl;

const createUser = async (role, label, vendorId = null) => {
  const user = await User.create({
    fullName: `Payout Account ${label}`,
    email: `payout-account-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "PayoutAccount-Test-Password-2026!",
    role,
    vendorId,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  return user;
};

const createVendor = async (owner, label) => {
  const created = await Vendor.create({
    businessName: `Payout Account ${label} Store`,
    slug: `payout-account-${label}-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "approved",
  });

  createdVendorIds.push(created._id);

  return created;
};

const createAccessToken = (userId) =>
  jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, {
    issuer: "nexamart-api",
    audience: "nexamart-client",
    expiresIn: "5m",
  });

const getCsrfCredentials = async () => {
  const response = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);

  assert.equal(response.status, 200);

  const cookies = response.headers.getSetCookie();

  assert.ok(cookies.length >= 2);

  const cookiePairs = cookies.map((cookie) => cookie.split(";")[0]);
  const sessionCookie = cookiePairs.find((cookie) =>
    cookie.startsWith(`${CSRF_SESSION_COOKIE}=`)
  );
  const tokenCookie = cookiePairs.find((cookie) =>
    cookie.startsWith(`${CSRF_TOKEN_COOKIE}=`)
  );

  assert.ok(sessionCookie);
  assert.ok(tokenCookie);

  const body = await response.json();

  return {
    csrfToken: body.data.csrfToken,
    cookies: cookiePairs,
  };
};

const sendRequest = async ({
  path: requestPath,
  method = "GET",
  user = null,
  body,
  includeCsrf = true,
  extraHeaders = {},
}) => {
  const cookies = [];
  let csrfToken;

  if (
    includeCsrf &&
    !["GET", "HEAD", "OPTIONS"].includes(method)
  ) {
    const csrf = await getCsrfCredentials();

    cookies.push(...csrf.cookies);
    csrfToken = csrf.csrfToken;
  }

  if (user) {
    cookies.push(
      `${ACCESS_COOKIE_NAME}=${createAccessToken(user._id)}`
    );
  }

  return fetch(`${baseUrl}${requestPath}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
      ...extraHeaders,
      ...(cookies.length > 0
        ? { Cookie: cookies.join("; ") }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
};

const readJson = async (response) => ({
  response,
  body: await response.json(),
});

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

const getStoredPayoutAccount = async () => {
  const stored = await Vendor.findById(vendor._id)
    .select("+payoutAccount")
    .lean();

  return stored.payoutAccount;
};

const getAuditEvents = (action) =>
  AuditEvent.find({
    entityType: "Vendor",
    entityId: vendor._id,
    ...(action ? { action } : {}),
  })
    .sort({ createdAt: 1 })
    .lean();

const seedAvailableSaleEntry = async (vendorId, net) =>
  VendorLedger.create({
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
    eventKey: `payout-account-sale-${new mongoose.Types.ObjectId()}`,
    description: "Seeded sale entry for payout account tests.",
  });

const runPayoutAccountMigration = async (args = [], envOverrides = {}) => {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [
        "src/scripts/backfill-vendor-payout-accounts.js",
        ...args,
      ],
      {
        cwd: backendRoot,
        env: {
          ...process.env,
          MONGODB_URI: integrationUri,
          PAYOUT_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
          NODE_ENV: "test",
          ...envOverrides,
        },
        timeout: 30000,
      }
    );

    return { code: 0, stdout, stderr };
  } catch (error) {
    return {
      code: error.code ?? 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
};

before(async () => {
  assert.ok(integrationUri, "INTEGRATION_TEST_MONGODB_URI is required.");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required.");
  assert.ok(process.env.CSRF_SECRET, "CSRF_SECRET is required.");

  for (const key of NOTIFICATION_ENV_KEYS) {
    originalEnv[key] = process.env[key];
  }

  delete process.env.NODE_TEST_CONTEXT;
  process.env.VENDOR_NOTIFICATIONS_ENABLED = "true";
  process.env.SMTP_HOST = "smtp.payout-account.test";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_USER = "notifications@example.test";
  process.env.SMTP_APP_PASSWORD = "notifications-test-password";

  emailService.sendVendorPayoutAccountUpdatedEmail = async (payload) => {
    sentPayoutAccountEmails.push(payload);
  };

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    DATABASE_NAME,
    "Unsafe database target. Payout account tests require the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  const { default: loadedApp } = await import("../../src/app.js");

  await new Promise((resolve, reject) => {
    server = loadedApp.listen(0, "127.0.0.1");
    server.once("listening", resolve);
    server.once("error", reject);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;

  users.customer = await createUser("customer", "Customer");
  users.admin = await createUser("admin", "Admin");
  users.superAdmin = await createUser("super_admin", "Super Admin");
  users.vendorOwner = await createUser("customer", "Vendor Owner");

  vendor = await createVendor(users.vendorOwner, "Main");

  await User.updateOne(
    { _id: users.vendorOwner._id },
    { $set: { role: "vendor", vendorId: vendor._id } }
  );
  users.vendorOwner.role = "vendor";
  users.vendorOwner.vendorId = vendor._id;
});

after(async () => {
  emailService.sendVendorPayoutAccountUpdatedEmail = originalEmailSender;

  for (const key of NOTIFICATION_ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }

  if (mongoose.connection.readyState !== 0) {
    await VendorPayout.deleteMany({
      $or: [
        { vendorId: { $in: createdVendorIds } },
        { _id: { $in: createdPayoutIds } },
      ],
    });
    await VendorLedger.deleteMany({
      vendorId: { $in: createdVendorIds },
    });
    await AuditEvent.deleteMany({
      $or: [
        { actorId: { $in: createdUserIds } },
        { entityId: { $in: createdVendorIds } },
      ],
    });
    await Vendor.deleteMany({ _id: { $in: createdVendorIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });
    await mongoose.connection
      .collection("nexamart_migrations")
      .deleteOne({ _id: MIGRATION_KEY });
    await mongoose.disconnect();
  }

  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});

test("payout account endpoints enforce authentication, CSRF and validation", async () => {
  const emptyRead = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/payout-account",
      user: users.vendorOwner,
    })
  );

  assert.equal(emptyRead.response.status, 200);
  assert.equal(emptyRead.body.data.payoutAccount, null);

  const unauthenticated = await sendRequest({
    path: "/api/v1/vendor/payout-account",
  });

  assert.equal(unauthenticated.status, 401);

  const missingCsrf = await sendRequest({
    path: "/api/v1/vendor/payout-account",
    method: "PUT",
    user: users.vendorOwner,
    includeCsrf: false,
    body: {
      method: "easypaisa",
      accountTitle: "Ali Traders",
      providerName: "Easypaisa",
      accountNumber: "03001234567",
    },
  });

  assert.equal(missingCsrf.status, 403);

  const invalidPayloads = [
    {
      method: "easypaisa",
      accountTitle: "Ali Traders",
      providerName: "Easypaisa",
      accountNumber: "03001234567",
      verificationStatus: "verified",
    },
    {
      method: "cash",
      accountTitle: "Ali Traders",
      providerName: "Cash",
      accountNumber: "03001234567",
    },
    {
      method: "bank_transfer",
      accountTitle: "Ali Traders",
      providerName: "HBL",
      accountNumber: "12",
    },
  ];

  for (const body of invalidPayloads) {
    const response = await sendRequest({
      path: "/api/v1/vendor/payout-account",
      method: "PUT",
      user: users.vendorOwner,
      body,
    });

    assert.equal(response.status, 400, await response.text());
  }

  assert.equal(await getStoredPayoutAccount(), undefined);
});

test("vendor can save a payout account with encrypted storage, masked response, audit and notification", async () => {
  const accountNumber = "PK36SCBL0000001123456702";

  const saved = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/payout-account",
      method: "PUT",
      user: users.vendorOwner,
      body: {
        method: "bank_transfer",
        accountTitle: "Nexa Demo Store",
        providerName: "HBL",
        accountNumber,
      },
    })
  );

  assert.equal(saved.response.status, 200, JSON.stringify(saved.body));
  assert.equal(
    saved.body.data.payoutAccount.maskedAccountNumber,
    "****6702"
  );
  assert.equal(
    saved.body.data.payoutAccount.verificationStatus,
    "unverified"
  );
  assert.equal(
    JSON.stringify(saved.body).includes(accountNumber),
    false,
    "Full account number must never be returned by the API."
  );
  assert.equal(
    saved.body.data.payoutAccount.accountNumberEncrypted,
    undefined
  );

  const stored = await getStoredPayoutAccount();

  assert.match(stored.accountNumberEncrypted, /^v1:/);
  assert.notEqual(stored.accountNumberEncrypted, accountNumber);
  assert.equal(
    stored.accountNumberEncrypted.includes(accountNumber),
    false
  );
  assert.equal(stored.accountNumberLast4, "6702");
  assert.equal(
    decryptPayoutValue(stored.accountNumberEncrypted),
    accountNumber
  );
  assert.equal(stored.verificationStatus, "unverified");

  const audits = await getAuditEvents("vendor.payout_account.updated");

  assert.equal(audits.length, 1);
  assert.equal(audits[0].before, null);
  assert.equal(
    audits[0].after.maskedAccountNumber,
    "****6702"
  );
  assert.equal(
    JSON.stringify(audits[0]).includes(accountNumber),
    false,
    "Audit events must not store the full account number."
  );
  assert.equal(
    JSON.stringify(audits[0]).includes("accountNumberEncrypted"),
    false
  );

  await waitFor(
    () => sentPayoutAccountEmails.length >= 1,
    { label: "payout account updated notification" }
  );

  assert.equal(sentPayoutAccountEmails.length, 1);
  assert.equal(sentPayoutAccountEmails[0].action, "updated");
  assert.equal(
    sentPayoutAccountEmails[0].maskedAccountNumber,
    "****6702"
  );
  assert.equal(
    JSON.stringify(sentPayoutAccountEmails[0]).includes(accountNumber),
    false,
    "Notifications must only contain the masked account number."
  );
});

test("updating the payout account resets verification and masks new details", async () => {
  const verified = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payout-account/verification`,
      method: "PATCH",
      user: users.superAdmin,
      body: { status: "verified" },
    })
  );

  assert.equal(verified.response.status, 200);
  assert.equal(
    verified.body.data.payoutAccount.verificationStatus,
    "verified"
  );

  const updated = await readJson(
    await sendRequest({
      path: "/api/v1/vendor/payout-account",
      method: "PUT",
      user: users.vendorOwner,
      body: {
        method: "easypaisa",
        accountTitle: "Ali Traders",
        providerName: "Easypaisa",
        accountNumber: "03001234567",
      },
    })
  );

  assert.equal(updated.response.status, 200);
  assert.equal(
    updated.body.data.payoutAccount.maskedAccountNumber,
    "****4567"
  );
  assert.equal(
    updated.body.data.payoutAccount.verificationStatus,
    "unverified"
  );
  assert.equal(
    JSON.stringify(updated.body).includes("03001234567"),
    false
  );

  const stored = await getStoredPayoutAccount();

  assert.equal(stored.verificationStatus, "unverified");
  assert.equal(stored.verifiedAt, null);
  assert.equal(stored.verifiedBy, null);
  assert.equal(stored.accountNumberLast4, "4567");

  const audits = await getAuditEvents("vendor.payout_account.updated");

  assert.equal(audits.length, 2);
  assert.equal(
    audits[1].before.maskedAccountNumber,
    "****6702"
  );
  assert.equal(
    audits[1].after.maskedAccountNumber,
    "****4567"
  );

  await waitFor(
    () => sentPayoutAccountEmails.length >= 3,
    { label: "payout account update notifications" }
  );

  assert.equal(sentPayoutAccountEmails.length, 3);
  assert.equal(sentPayoutAccountEmails[2].action, "updated");
});

test("only super-admins can verify, unverify or reveal payout account details", async () => {
  const adminMasked = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payout-account`,
      user: users.admin,
    })
  );

  assert.equal(adminMasked.response.status, 200);
  assert.equal(
    adminMasked.body.data.payoutAccount.maskedAccountNumber,
    "****4567"
  );
  assert.equal(
    JSON.stringify(adminMasked.body).includes("03001234567"),
    false
  );

  const adminVerify = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payout-account/verification`,
    method: "PATCH",
    user: users.admin,
    body: { status: "verified" },
  });

  assert.equal(adminVerify.status, 403);

  const adminReveal = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payout-account/reveal`,
    method: "POST",
    user: users.admin,
    body: {},
  });

  assert.equal(adminReveal.status, 403);

  const vendorAdminAccess = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payout-account`,
    user: users.vendorOwner,
  });

  assert.equal(vendorAdminAccess.status, 403);

  const verified = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payout-account/verification`,
      method: "PATCH",
      user: users.superAdmin,
      body: { status: "verified", reason: "Verified bank details." },
    })
  );

  assert.equal(verified.response.status, 200);
  assert.equal(
    verified.body.data.payoutAccount.verificationStatus,
    "verified"
  );

  const revealed = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payout-account/reveal`,
      method: "POST",
      user: users.superAdmin,
      body: { reason: "Payout preparation." },
    })
  );

  assert.equal(revealed.response.status, 200);
  assert.equal(
    revealed.body.data.payoutAccount.accountNumber,
    "03001234567"
  );
  assert.equal(
    revealed.body.data.payoutAccount.maskedAccountNumber,
    "****4567"
  );

  const verifyAudit = await getAuditEvents(
    "vendor.payout_account.verified"
  );
  const revealAudit = await getAuditEvents(
    "vendor.payout_account.revealed"
  );

  // One verification from the update-reset test plus this verification.
  assert.equal(verifyAudit.length, 2);
  assert.equal(revealAudit.length, 1);
  assert.equal(
    JSON.stringify(revealAudit[0]).includes("03001234567"),
    false,
    "Reveal audit events must only store the masked account number."
  );

  const unverified = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payout-account/verification`,
      method: "PATCH",
      user: users.superAdmin,
      body: { status: "unverified", reason: "Re-check requested." },
    })
  );

  assert.equal(unverified.response.status, 200);
  assert.equal(
    unverified.body.data.payoutAccount.verificationStatus,
    "unverified"
  );

  assert.equal(
    (await getAuditEvents("vendor.payout_account.unverified")).length,
    1
  );

  await waitFor(
    () => sentPayoutAccountEmails.at(-1)?.action === "unverified",
    { label: "payout account unverified notification" }
  );
});

test("payout creation requires a verified account while idempotent replay still works", async () => {
  const emailCountBefore = sentPayoutAccountEmails.length;

  await seedAvailableSaleEntry(vendor._id, 1000);

  const idempotencyKey = `payout-account-${new mongoose.Types.ObjectId()}`;
  const payoutPayload = {
    amount: 100,
    method: "easypaisa",
    externalReference: `TXN-${suffix}`,
    note: "Payout account verification test.",
  };

  const blocked = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payouts`,
    method: "POST",
    user: users.superAdmin,
    extraHeaders: { "Idempotency-Key": idempotencyKey },
    body: payoutPayload,
  });

  assert.equal(blocked.status, 409, await blocked.text());

  const verified = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payout-account/verification`,
    method: "PATCH",
    user: users.superAdmin,
    body: { status: "verified" },
  });

  assert.equal(verified.status, 200);

  const created = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payouts`,
      method: "POST",
      user: users.superAdmin,
      extraHeaders: { "Idempotency-Key": idempotencyKey },
      body: payoutPayload,
    })
  );

  assert.equal(created.response.status, 201, JSON.stringify(created.body));
  createdPayoutIds.push(created.body.data.payout._id);

  const unverified = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payout-account/verification`,
    method: "PATCH",
    user: users.superAdmin,
    body: { status: "unverified" },
  });

  assert.equal(unverified.status, 200);

  const replayed = await readJson(
    await sendRequest({
      path: `/api/v1/admin/vendors/${vendor._id}/payouts`,
      method: "POST",
      user: users.superAdmin,
      extraHeaders: { "Idempotency-Key": idempotencyKey },
      body: payoutPayload,
    })
  );

  assert.equal(replayed.response.status, 200);
  assert.equal(replayed.body.data.replayed, true);
  assert.equal(
    replayed.body.data.payout._id.toString(),
    created.body.data.payout._id.toString()
  );

  const blockedNew = await sendRequest({
    path: `/api/v1/admin/vendors/${vendor._id}/payouts`,
    method: "POST",
    user: users.superAdmin,
    extraHeaders: {
      "Idempotency-Key": `payout-account-new-${new mongoose.Types.ObjectId()}`,
    },
    body: payoutPayload,
  });

  assert.equal(blockedNew.status, 409, await blockedNew.text());

  assert.equal(
    await VendorPayout.countDocuments({ vendorId: vendor._id }),
    1
  );

  await waitFor(
    () => sentPayoutAccountEmails.length >= emailCountBefore + 2,
    { label: "payout account status notifications" }
  );
});

test("legacy payout account backfill supports dry-run and safe conversion", async () => {
  const legacyAccountNumber = "PK00LEGACY1234567890";
  const vendorsCollection = mongoose.connection.collection("vendors");

  const legacyInsert = await vendorsCollection.insertOne({
    businessName: "Legacy Payout Store",
    slug: `legacy-payout-${new mongoose.Types.ObjectId()}`,
    ownerId: users.customer._id,
    status: "approved",
    payoutAccount: {
      bankName: "Legacy Bank",
      accountNumber: legacyAccountNumber,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  createdVendorIds.push(legacyInsert.insertedId);

  const invalidInsert = await vendorsCollection.insertOne({
    businessName: "Invalid Legacy Payout Store",
    slug: `invalid-legacy-payout-${new mongoose.Types.ObjectId()}`,
    ownerId: users.customer._id,
    status: "approved",
    payoutAccount: {
      bankName: "Legacy Bank",
      accountNumber: "12",
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  createdVendorIds.push(invalidInsert.insertedId);

  const dryRun = await runPayoutAccountMigration(["--dry-run"]);

  assert.equal(dryRun.code, 0, dryRun.stderr || dryRun.stdout);
  assert.match(dryRun.stdout, /"dryRun": true/);
  assert.match(dryRun.stdout, /"success": true/);

  const untouched = await vendorsCollection.findOne({
    _id: legacyInsert.insertedId,
  });

  assert.equal(
    untouched.payoutAccount.accountNumber,
    legacyAccountNumber
  );
  assert.equal(
    untouched.payoutAccount.accountNumberEncrypted,
    undefined
  );

  const applied = await runPayoutAccountMigration();

  assert.equal(applied.code, 0, applied.stderr || applied.stdout);
  assert.match(applied.stdout, /"success": true/);

  const migrated = await vendorsCollection.findOne({
    _id: legacyInsert.insertedId,
  });

  assert.equal(migrated.payoutAccount.accountNumber, undefined);
  assert.equal(migrated.payoutAccount.bankName, undefined);
  assert.equal(migrated.payoutAccount.method, "bank_transfer");
  assert.equal(migrated.payoutAccount.accountTitle, "Legacy Payout Store");
  assert.equal(migrated.payoutAccount.providerName, "Legacy Bank");
  assert.equal(migrated.payoutAccount.accountNumberLast4, "7890");
  assert.equal(
    migrated.payoutAccount.verificationStatus,
    "unverified"
  );
  assert.match(migrated.payoutAccount.accountNumberEncrypted, /^v1:/);
  assert.equal(
    decryptPayoutValue(migrated.payoutAccount.accountNumberEncrypted),
    legacyAccountNumber
  );
  assert.equal(
    applied.stdout.includes(legacyAccountNumber),
    false,
    "Migration output must never print account numbers."
  );

  const invalid = await vendorsCollection.findOne({
    _id: invalidInsert.insertedId,
  });

  assert.equal(invalid.payoutAccount.accountNumber, "12");
  assert.equal(
    invalid.payoutAccount.accountNumberEncrypted,
    undefined
  );

  const missingKey = await runPayoutAccountMigration([], {
    PAYOUT_ENCRYPTION_KEY: "",
  });

  assert.notEqual(missingKey.code, 0);
  assert.match(missingKey.stderr, /PAYOUT_ENCRYPTION_KEY/);
});
