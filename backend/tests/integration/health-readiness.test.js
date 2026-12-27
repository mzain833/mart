import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

const EXPECTED_DATABASE = "nexamart_integration_test";
const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const { default: app } = await import("../../src/app.js");

let server;
let baseUrl;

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
    EXPECTED_DATABASE,
    "Unsafe database target. Tests must never use the existing test database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test("readiness endpoint reports ready when MongoDB is reachable", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health/ready`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.status, "ready");
  assert.equal(body.checks.mongodb.status, "up");
  assert.equal(typeof body.checks.smtp.configured, "boolean");
  assert.equal(typeof body.checks.cloudinary.configured, "boolean");
});
