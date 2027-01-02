import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

const BASE_ENV = Object.freeze({
  NODE_ENV: "development",
  PORT: "5000",
  LOG_LEVEL: "info",
  CLIENT_URL: "http://localhost:5173",
  JWT_SECRET: "a".repeat(64),
  CSRF_SECRET: "b".repeat(64),
  MONGODB_URI: "mongodb://127.0.0.1:27017/nexamart_test",
  ADMIN_EMAIL: "",
  CLOUDINARY_CLOUD_NAME: "",
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
  SMTP_HOST: "",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_REQUIRE_TLS: "true",
  SMTP_USER: "",
  SMTP_APP_PASSWORD: "",
  SMTP_FROM_NAME: "NexaMart",
  SMTP_FROM_EMAIL: "",
  SMTP_REPLY_TO: "",
  FEATURE_VENDOR_PUBLIC_VISIBILITY: "false",
  FEATURE_VENDOR_DEFAULT_ASSIGNMENT: "true",
  FEATURE_VENDOR_SELF_SERVICE: "false",
  PLATFORM_DEFAULT_COMMISSION_RATE: "0.10",
  VENDOR_RETURN_WINDOW_DAYS: "7",
  PAYOUT_ENCRYPTION_KEY: "",
  VENDOR_NOTIFICATIONS_ENABLED: "true",
  CUSTOMER_NOTIFICATIONS_ENABLED: "true",
  LEGACY_VENDOR_ID: "",
  LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE: "false",
  MIGRATION_BATCH_SIZE: "250",
  ORDER_ITEM_MIGRATION_BATCH_SIZE: "100",
  LEDGER_RECONCILE_BATCH_SIZE: "200",
});

const ORIGINAL_ENV = {};
let importCounter = 0;

const applyEnv = (overrides = {}) => {
  const values = { ...BASE_ENV, ...overrides };

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
};

const loadEnv = (overrides = {}) => {
  applyEnv(overrides);
  importCounter += 1;
  return import(`../../src/config/env.js?env-case=${importCounter}`);
};

beforeEach(() => {
  for (const key of Object.keys(BASE_ENV)) {
    ORIGINAL_ENV[key] = Object.prototype.hasOwnProperty.call(
      process.env,
      key
    )
      ? process.env[key]
      : undefined;
  }
});

afterEach(() => {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("valid development environment passes validation", async () => {
  await assert.doesNotReject(loadEnv());
});

test("missing required variables fail fast", async () => {
  await assert.rejects(
    loadEnv({ JWT_SECRET: undefined }),
    /Missing required environment variables: JWT_SECRET/
  );
});

test("invalid feature flags and log level are rejected", async () => {
  await assert.rejects(
    loadEnv({ FEATURE_VENDOR_SELF_SERVICE: "maybe" }),
    /FEATURE_VENDOR_SELF_SERVICE must be one of/
  );

  await assert.rejects(
    loadEnv({ LOG_LEVEL: "verbose" }),
    /LOG_LEVEL must be one of debug, info, warn or error/
  );
});

test("optional integration formats and ranges are validated", async () => {
  await assert.rejects(
    loadEnv({ SMTP_PORT: "70000" }),
    /SMTP_PORT must be a whole number between 1 and 65535/
  );

  await assert.rejects(
    loadEnv({ SMTP_FROM_EMAIL: "not-an-email" }),
    /SMTP_FROM_EMAIL must be a valid email address/
  );

  await assert.rejects(
    loadEnv({ LEGACY_VENDOR_ID: "not-an-object-id" }),
    /LEGACY_VENDOR_ID must be a valid 24-character MongoDB ObjectId/
  );

  await assert.rejects(
    loadEnv({ VENDOR_RETURN_WINDOW_DAYS: "400" }),
    /VENDOR_RETURN_WINDOW_DAYS must be a whole number between 0 and 365/
  );

  await assert.rejects(
    loadEnv({ PLATFORM_DEFAULT_COMMISSION_RATE: "1.5" }),
    /PLATFORM_DEFAULT_COMMISSION_RATE must be a number between 0 and 1/
  );
});

test("payout encryption key format is validated", async () => {
  await assert.doesNotReject(
    loadEnv({ PAYOUT_ENCRYPTION_KEY: "a".repeat(64) })
  );

  await assert.doesNotReject(
    loadEnv({
      PAYOUT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    })
  );

  await assert.rejects(
    loadEnv({ PAYOUT_ENCRYPTION_KEY: "too-short" }),
    /PAYOUT_ENCRYPTION_KEY must be a 32-byte key/
  );
});

const PRODUCTION_INTEGRATIONS = Object.freeze({
  NODE_ENV: "production",
  CLIENT_URL: "https://shop.example.com",
  SMTP_HOST: "smtp.example.com",
  SMTP_USER: "mailer@example.com",
  SMTP_APP_PASSWORD: "app-password",
  CLOUDINARY_CLOUD_NAME: "nexamart",
  CLOUDINARY_API_KEY: "key",
  CLOUDINARY_API_SECRET: "secret",
});

test("production requires SMTP and Cloudinary configuration", async () => {
  const production = {
    NODE_ENV: "production",
    CLIENT_URL: "https://shop.example.com",
  };

  await assert.rejects(
    loadEnv(production),
    /Missing required production SMTP environment variables/
  );

  await assert.rejects(
    loadEnv({
      ...production,
      SMTP_HOST: "smtp.example.com",
      SMTP_USER: "mailer@example.com",
      SMTP_APP_PASSWORD: "app-password",
    }),
    /Missing required production Cloudinary environment variables/
  );
});

test("production requires a payout encryption key", async () => {
  await assert.rejects(
    loadEnv(PRODUCTION_INTEGRATIONS),
    /PAYOUT_ENCRYPTION_KEY is required in production/
  );

  await assert.doesNotReject(
    loadEnv({
      ...PRODUCTION_INTEGRATIONS,
      PAYOUT_ENCRYPTION_KEY: "a".repeat(64),
    })
  );
});
