import "dotenv/config";

import assert from "node:assert/strict";
import {
  after,
  before,
  beforeEach,
  test,
} from "node:test";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import LoginRateLimit from "../../src/models/security/LoginRateLimit.model.js";

const DATABASE_NAME = "nexamart_integration_test";
const CSRF_SESSION_COOKIE = "nexamart_csrf_session";
const CSRF_TOKEN_COOKIE = "nexamart_csrf_token";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;
const suffix = new mongoose.Types.ObjectId().toString();

const createdUserIds = [];
let server;
let baseUrl;

const waitForFinishHandlers = () =>
  new Promise((resolve) => setTimeout(resolve, 150));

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

const login = (csrf, { email, password }) =>
  fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf.csrfToken,
      Cookie: csrf.cookies.join("; "),
    },
    body: JSON.stringify({ email, password }),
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
    "Unsafe database target. Login rate-limit tests require the dedicated integration database."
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
  // Every test starts with fresh shared login buckets regardless of order.
  await LoginRateLimit.deleteMany({ key: /^login:/ });
});

after(async () => {
  try {
    await Promise.all(
      createdUserIds.map((id) => User.deleteOne({ _id: id }))
    );
    await LoginRateLimit.deleteMany({ key: /^login:/ });
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
});

test("the sixth failed login attempt for one identity returns 429", async () => {
  const csrf = await getCsrfCredentials();
  const email = `login-limit-${suffix}@nexamart.test`;
  const password = "Wrong-Login-Password-2026!";

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await login(csrf, { email, password });

    assert.equal(
      response.status,
      401,
      `Attempt ${attempt} must be rejected as invalid credentials.`
    );
  }

  const blocked = await login(csrf, { email, password });

  assert.equal(blocked.status, 429);

  const body = await blocked.json();

  assert.equal(body.success, false);

  // Another identity from the same IP is still below both caps.
  const otherIdentity = await login(csrf, {
    email: `login-limit-other-${suffix}@nexamart.test`,
    password,
  });

  assert.equal(otherIdentity.status, 401);
});

test("rotating identities still hits the per-IP cap", async () => {
  const csrf = await getCsrfCredentials();
  const password = "Wrong-Login-Password-2026!";

  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const response = await login(csrf, {
      email: `login-rotate-${attempt}-${suffix}@nexamart.test`,
      password,
    });

    assert.equal(
      response.status,
      401,
      `Attempt ${attempt} must be rejected as invalid credentials.`
    );
  }

  const blocked = await login(csrf, {
    email: `login-rotate-blocked-${suffix}@nexamart.test`,
    password,
  });

  assert.equal(blocked.status, 429);
});

test("a successful login removes its failed-attempt hit", async () => {
  const email = `login-success-${suffix}@nexamart.test`;
  const password = "Correct-Login-Password-2026!";

  const user = await User.create({
    fullName: "Login Limit User",
    email,
    phone: `03${String(Date.now()).slice(-9)}`,
    password,
    role: "customer",
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);

  const csrf = await getCsrfCredentials();

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const response = await login(csrf, {
      email,
      password: "Wrong-Login-Password-2026!",
    });

    assert.equal(response.status, 401);
  }

  const success = await login(csrf, { email, password });

  assert.equal(success.status, 200);

  await waitForFinishHandlers();

  // Hits are now 4 (5 during the request minus one for the success), so the
  // fifth hit is still allowed and only the sixth is blocked.
  const fifth = await login(csrf, {
    email,
    password: "Wrong-Login-Password-2026!",
  });

  assert.equal(fifth.status, 401);

  const sixth = await login(csrf, {
    email,
    password: "Wrong-Login-Password-2026!",
  });

  assert.equal(sixth.status, 429);
});
