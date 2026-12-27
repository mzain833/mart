import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.CSRF_SECRET = "c".repeat(64);
process.env.JWT_SECRET = "j".repeat(64);

const { default: app } = await import("../../src/app.js");
const { default: healthService } = await import(
  "../../src/services/health/health.service.js"
);

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test("liveness endpoint stays static and available without MongoDB", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, "NexaMart API is operational.");
  assert.equal(body.environment, "test");
});

test("readiness endpoint fails with 503 when MongoDB is not connected", async () => {
  assert.notEqual(mongoose.connection.readyState, 1);

  const response = await fetch(`${baseUrl}/api/v1/health/ready`);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.success, false);
  assert.equal(body.status, "not_ready");
  assert.equal(body.checks.mongodb.status, "down");
  assert.equal(typeof body.checks.smtp.configured, "boolean");
  assert.equal(typeof body.checks.cloudinary.configured, "boolean");
});

test("readiness reports integration configured flags without leaking values", async () => {
  const previous = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_APP_PASSWORD: process.env.SMTP_APP_PASSWORD,
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
  };

  try {
    for (const key of Object.keys(previous)) {
      delete process.env[key];
    }

    let result = await healthService.getReadiness({ timeoutMs: 50 });

    assert.equal(result.checks.smtp.configured, false);
    assert.equal(result.checks.cloudinary.configured, false);

    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "mailer@example.com";
    process.env.SMTP_APP_PASSWORD = "secret-value";
    process.env.CLOUDINARY_CLOUD_NAME = "demo";
    process.env.CLOUDINARY_API_KEY = "key";
    process.env.CLOUDINARY_API_SECRET = "secret";

    result = await healthService.getReadiness({ timeoutMs: 50 });

    assert.equal(result.checks.smtp.configured, true);
    assert.equal(result.checks.cloudinary.configured, true);
    assert.equal(JSON.stringify(result).includes("secret-value"), false);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("database ping returns false when the connection is not ready", async () => {
  assert.equal(await healthService.pingDatabase({ timeoutMs: 50 }), false);
});
