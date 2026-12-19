import "dotenv/config";

import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  after,
  afterEach,
  before,
  beforeEach,
  test,
} from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import LoginRateLimit from "../../src/models/security/LoginRateLimit.model.js";
import emailService from "../../src/services/email/email.service.js";
import authService from "../../src/services/auth/auth.service.js";

const DATABASE_NAME = "nexamart_integration_test";
const ACCESS_COOKIE_NAME = "nexamart_access_token";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;
const suffix = new mongoose.Types.ObjectId().toString();
const oldPassword = "Old-Password-2026!";
const newPassword = "New-Password-2026!";

const createdEmails = [];
const sentResetEmails = [];
const originalSendPasswordResetEmail =
  emailService.sendPasswordResetEmail;

let sequence = 0;
let server;
let baseUrl;

const delay = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const getCsrfCredentials = async () => {
  const response = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);

  assert.equal(response.status, 200);

  const cookies = response.headers.getSetCookie();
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

  return {
    csrfToken: body.data.csrfToken,
    cookies: cookiePairs,
  };
};

const postJson = (path, body, csrf) =>
  fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf.csrfToken,
      Cookie: csrf.cookies.join("; "),
    },
    body: JSON.stringify(body),
  });

const createTestUser = async ({
  emailVerified = true,
  isActive = true,
  password = oldPassword,
} = {}) => {
  sequence += 1;

  const email =
    `password-reset-${suffix}-${sequence}@nexamart.test`;

  const user = await User.create({
    fullName: "Password Reset Tester",
    email,
    phone: "03001234567",
    password,
    role: "customer",
    isActive,
    emailVerified,
  });

  createdEmails.push(email);

  return { user, email, password };
};

const waitForResetEmail = async (recipient) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const email = sentResetEmails.find(
      (entry) => entry.email === recipient
    );

    if (email) {
      return email;
    }

    await delay(10);
  }

  throw new Error(
    `No password reset email was dispatched to ${recipient}.`
  );
};

const tokenHash = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const seedResetToken = async (userId, { token, expiresAt }) => {
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        passwordResetTokenHash: tokenHash(token),
        passwordResetExpiresAt: expiresAt,
      },
    }
  );
};

const buildAccessCookie = (token) =>
  `${ACCESS_COOKIE_NAME}=${token}`;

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

  assert.ok(
    process.env.CLIENT_URL,
    "CLIENT_URL is required for reset link tests."
  );

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    DATABASE_NAME,
    "Unsafe database target. Password reset tests require the dedicated integration database."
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
});

beforeEach(async () => {
  sentResetEmails.length = 0;

  emailService.sendPasswordResetEmail = async (payload) => {
    sentResetEmails.push(payload);
  };

  await LoginRateLimit.deleteMany({
    key: /^(forgot-password|reset-password):/,
  });
});

afterEach(() => {
  emailService.sendPasswordResetEmail =
    originalSendPasswordResetEmail;
});

after(async () => {
  try {
    emailService.sendPasswordResetEmail =
      originalSendPasswordResetEmail;

    if (createdEmails.length > 0) {
      await User.deleteMany({
        email: { $in: createdEmails },
      });
    }

    await LoginRateLimit.deleteMany({
      key: /^(forgot-password|reset-password):/,
    });
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
});

test("forgot-password gives the same response for unknown and inactive accounts and sends no email", async () => {
  const inactive = await createTestUser({ isActive: false });
  const csrf = await getCsrfCredentials();
  const unknownEmail =
    `password-reset-${suffix}-unknown@nexamart.test`;

  const unknownResponse = await postJson(
    "/api/v1/auth/forgot-password",
    { email: unknownEmail },
    csrf
  );
  const inactiveResponse = await postJson(
    "/api/v1/auth/forgot-password",
    { email: inactive.email },
    csrf
  );

  assert.equal(unknownResponse.status, 200);
  assert.equal(inactiveResponse.status, 200);

  const unknownBody = await unknownResponse.json();
  const inactiveBody = await inactiveResponse.json();

  assert.equal(unknownBody.success, true);
  assert.equal(inactiveBody.success, true);
  assert.equal(unknownBody.message, inactiveBody.message);
  assert.equal(unknownBody.data, null);
  assert.equal(inactiveBody.data, null);
  assert.match(
    unknownResponse.headers.get("cache-control") || "",
    /no-store/i
  );

  await delay(30);

  assert.equal(sentResetEmails.length, 0);

  const stored = await User.collection.findOne(
    { _id: inactive.user._id },
    {
      projection: {
        passwordResetTokenHash: 1,
        passwordResetExpiresAt: 1,
      },
    }
  );

  assert.equal(stored.passwordResetTokenHash, undefined);
  assert.equal(stored.passwordResetExpiresAt, undefined);
});

test("password reset changes the password, consumes the hashed token and invalidates existing sessions", async () => {
  const { user, email } = await createTestUser();
  const csrf = await getCsrfCredentials();

  const forgotResponse = await postJson(
    "/api/v1/auth/forgot-password",
    { email: email.toUpperCase() },
    csrf
  );

  assert.equal(forgotResponse.status, 200);

  const forgotBody = await forgotResponse.json();

  assert.equal(forgotBody.success, true);
  assert.match(forgotBody.message, /If an account exists/i);

  const dispatched = await waitForResetEmail(email);
  const resetUrl = new URL(dispatched.resetUrl);
  const expectedClientUrl = new URL(process.env.CLIENT_URL);
  const token = resetUrl.searchParams.get("token") || "";

  assert.equal(resetUrl.origin, expectedClientUrl.origin);
  assert.equal(resetUrl.pathname, "/reset-password");
  assert.match(token, /^[a-f0-9]{64}$/);

  const beforeReset = await User.collection.findOne(
    { _id: user._id },
    {
      projection: {
        password: 1,
        passwordResetTokenHash: 1,
        passwordResetExpiresAt: 1,
        tokenVersion: 1,
      },
    }
  );

  assert.equal(
    beforeReset.passwordResetTokenHash,
    tokenHash(token)
  );
  assert.notEqual(beforeReset.passwordResetTokenHash, token);
  assert.ok(
    beforeReset.passwordResetExpiresAt instanceof Date
  );

  const expiresInMs =
    beforeReset.passwordResetExpiresAt.getTime() - Date.now();

  assert.ok(
    expiresInMs > 29 * 60 * 1000 &&
      expiresInMs <= 30 * 60 * 1000,
    "Reset token expiry must be 30 minutes."
  );

  const oldLogin = await authService.login({
    email,
    password: oldPassword,
  });
  const oldAccessCookie = buildAccessCookie(oldLogin.token);

  assert.match(
    oldAccessCookie,
    /^nexamart_access_token=.+/
  );

  const resetResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token,
      password: newPassword,
      confirmPassword: newPassword,
    },
    csrf
  );

  assert.equal(resetResponse.status, 200);

  const resetBody = await resetResponse.json();

  assert.equal(resetBody.success, true);
  assert.match(resetBody.message, /Password reset successfully/i);
  assert.ok(
    resetResponse.headers
      .getSetCookie()
      .some((cookie) =>
        cookie.startsWith(`${ACCESS_COOKIE_NAME}=;`)
      ),
    "Reset must clear the current access cookie."
  );

  const afterReset = await User.collection.findOne(
    { _id: user._id },
    {
      projection: {
        password: 1,
        passwordResetTokenHash: 1,
        passwordResetExpiresAt: 1,
        emailVerified: 1,
        tokenVersion: 1,
      },
    }
  );

  assert.equal(afterReset.passwordResetTokenHash, undefined);
  assert.equal(afterReset.passwordResetExpiresAt, undefined);
  assert.equal(afterReset.emailVerified, true);
  assert.equal(afterReset.tokenVersion, 1);
  assert.notEqual(afterReset.password, beforeReset.password);
  assert.equal(
    await bcrypt.compare(newPassword, afterReset.password),
    true
  );

  const reuseResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token,
      password: "Another-Password-2026!",
      confirmPassword: "Another-Password-2026!",
    },
    csrf
  );

  assert.equal(reuseResponse.status, 400);

  const reuseBody = await reuseResponse.json();

  assert.equal(reuseBody.success, false);
  assert.match(reuseBody.message, /invalid or has expired/i);

  const oldSessionResponse = await fetch(
    `${baseUrl}/api/v1/auth/me`,
    {
      headers: {
        Cookie: oldAccessCookie,
      },
    }
  );

  assert.equal(oldSessionResponse.status, 401);

  await assert.rejects(
    authService.login({ email, password: oldPassword }),
    (error) => error.statusCode === 401
  );

  const newLogin = await authService.login({
    email,
    password: newPassword,
  });

  assert.equal(newLogin.user.email, email);
  assert.equal(newLogin.user.tokenVersion, undefined);
  assert.equal(newLogin.user.password, undefined);
  assert.equal(
    newLogin.user.passwordResetTokenHash,
    undefined
  );

  const newAccessCookie = buildAccessCookie(newLogin.token);
  const meResponse = await fetch(
    `${baseUrl}/api/v1/auth/me`,
    {
      headers: {
        Cookie: newAccessCookie,
      },
    }
  );

  assert.equal(meResponse.status, 200);

  const meBody = await meResponse.json();

  assert.equal(meBody.data.user.tokenVersion, undefined);
  assert.equal(meBody.data.user.password, undefined);
});

test("reset-password rejects expired, inactive and malformed requests without changing the password", async () => {
  const active = await createTestUser();
  const expiredAccount = await createTestUser();
  const inactive = await createTestUser({ isActive: false });
  const csrf = await getCsrfCredentials();
  const expiredToken = crypto.randomBytes(32).toString("hex");
  const inactiveToken = crypto.randomBytes(32).toString("hex");
  const activeToken = crypto.randomBytes(32).toString("hex");

  await seedResetToken(expiredAccount.user._id, {
    token: expiredToken,
    expiresAt: new Date(Date.now() - 60 * 1000),
  });
  await seedResetToken(inactive.user._id, {
    token: inactiveToken,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  await seedResetToken(active.user._id, {
    token: activeToken,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  const expiredResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token: expiredToken,
      password: newPassword,
      confirmPassword: newPassword,
    },
    csrf
  );
  const inactiveResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token: inactiveToken,
      password: newPassword,
      confirmPassword: newPassword,
    },
    csrf
  );
  const malformedResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token: "not-a-valid-token",
      password: newPassword,
      confirmPassword: newPassword,
    },
    csrf
  );
  const mismatchResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token: activeToken,
      password: newPassword,
      confirmPassword: "Different-Password-2026!",
    },
    csrf
  );
  const shortPasswordResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token: activeToken,
      password: "short",
      confirmPassword: "short",
    },
    csrf
  );
  const longPassword = "a".repeat(73);
  const longPasswordResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token: activeToken,
      password: longPassword,
      confirmPassword: longPassword,
    },
    csrf
  );

  assert.equal(expiredResponse.status, 400);
  assert.equal(inactiveResponse.status, 400);
  assert.equal(malformedResponse.status, 400);
  assert.equal(mismatchResponse.status, 400);
  assert.equal(shortPasswordResponse.status, 400);
  assert.equal(longPasswordResponse.status, 400);

  const expiredBody = await expiredResponse.json();
  const inactiveBody = await inactiveResponse.json();
  const malformedBody = await malformedResponse.json();
  const mismatchBody = await mismatchResponse.json();
  const shortBody = await shortPasswordResponse.json();
  const longBody = await longPasswordResponse.json();

  assert.match(expiredBody.message, /invalid or has expired/i);
  assert.match(inactiveBody.message, /invalid or has expired/i);
  assert.equal(malformedBody.message, "Request validation failed.");
  assert.equal(mismatchBody.message, "Request validation failed.");
  assert.equal(shortBody.message, "Request validation failed.");
  assert.equal(longBody.message, "Request validation failed.");
  assert.equal(
    mismatchBody.errors[0].field,
    "confirmPassword"
  );

  const expiredStored = await User.collection.findOne(
    { _id: expiredAccount.user._id },
    {
      projection: {
        password: 1,
        tokenVersion: 1,
      },
    }
  );

  assert.equal(
    await bcrypt.compare(oldPassword, expiredStored.password),
    true
  );
  assert.equal(expiredStored.tokenVersion ?? 0, 0);

  const stored = await User.collection.findOne(
    { _id: active.user._id },
    {
      projection: {
        password: 1,
        passwordResetTokenHash: 1,
        tokenVersion: 1,
      },
    }
  );

  assert.equal(
    await bcrypt.compare(oldPassword, stored.password),
    true
  );
  assert.equal(stored.passwordResetTokenHash, tokenHash(activeToken));
  assert.equal(stored.tokenVersion ?? 0, 0);

  const inactiveStored = await User.collection.findOne(
    { _id: inactive.user._id },
    {
      projection: {
        password: 1,
      },
    }
  );

  assert.equal(
    await bcrypt.compare(oldPassword, inactiveStored.password),
    true
  );
});

test("an unverified active account can reset its password and becomes verified", async () => {
  const { user, email } = await createTestUser({
    emailVerified: false,
  });
  const csrf = await getCsrfCredentials();

  const forgotResponse = await postJson(
    "/api/v1/auth/forgot-password",
    { email },
    csrf
  );

  assert.equal(forgotResponse.status, 200);

  const dispatched = await waitForResetEmail(email);
  const token = new URL(dispatched.resetUrl).searchParams.get(
    "token"
  );

  assert.ok(token);

  const resetResponse = await postJson(
    "/api/v1/auth/reset-password",
    {
      token,
      password: newPassword,
      confirmPassword: newPassword,
    },
    csrf
  );

  assert.equal(resetResponse.status, 200);

  const stored = await User.collection.findOne(
    { _id: user._id },
    {
      projection: {
        emailVerified: 1,
        emailVerificationTokenHash: 1,
        passwordResetTokenHash: 1,
      },
    }
  );

  assert.equal(stored.emailVerified, true);
  assert.equal(stored.emailVerificationTokenHash, undefined);
  assert.equal(stored.passwordResetTokenHash, undefined);

  const login = await authService.login({
    email,
    password: newPassword,
  });

  assert.equal(login.user.email, email);
  assert.ok(login.token);
});

test("forgot-password limits repeated requests per email and IP", async () => {
  const csrf = await getCsrfCredentials();
  const email =
    `password-reset-${suffix}-limited@nexamart.test`;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await postJson(
      "/api/v1/auth/forgot-password",
      { email },
      csrf
    );

    assert.equal(response.status, 200);
  }

  const blocked = await postJson(
    "/api/v1/auth/forgot-password",
    { email },
    csrf
  );

  assert.equal(blocked.status, 429);

  const blockedBody = await blocked.json();

  assert.equal(blockedBody.success, false);
  assert.match(
    blockedBody.message,
    /Too many password reset requests/i
  );

  const otherEmail = await postJson(
    "/api/v1/auth/forgot-password",
    {
      email: `password-reset-${suffix}-other@nexamart.test`,
    },
    csrf
  );

  assert.equal(otherEmail.status, 200);
});

test("reset-password rate limits repeated attempts per IP", async () => {
  const csrf = await getCsrfCredentials();
  const token = "f".repeat(64);
  const password = "Password-Reset-2026!";

  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const response = await postJson(
      "/api/v1/auth/reset-password",
      {
        token,
        password,
        confirmPassword: password,
      },
      csrf
    );

    assert.equal(
      response.status,
      400,
      `Attempt ${attempt} must be rejected as an invalid reset link.`
    );
  }

  const blocked = await postJson(
    "/api/v1/auth/reset-password",
    {
      token,
      password,
      confirmPassword: password,
    },
    csrf
  );

  assert.equal(blocked.status, 429);

  const body = await blocked.json();

  assert.equal(body.success, false);
  assert.match(body.message, /Too many password reset attempts/i);
});
