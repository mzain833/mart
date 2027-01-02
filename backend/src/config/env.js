import "dotenv/config";

import {
  CLOUDINARY_ENV,
  SMTP_CONNECTION_ENV,
} from "./integrations.js";
import { isValidPayoutEncryptionKey } from "../utils/payoutCrypto.js";

const REQUIRED_ENV = [
  "JWT_SECRET",
  "CSRF_SECRET",
  "MONGODB_URI",
  "CLIENT_URL",
];

const BOOLEAN_VALUES = new Set([
  "1",
  "true",
  "yes",
  "on",
  "0",
  "false",
  "no",
  "off",
]);

const LOG_LEVELS = new Set(["debug", "info", "warn", "error"]);

const BOOLEAN_ENV_KEYS = [
  "FEATURE_VENDOR_PUBLIC_VISIBILITY",
  "FEATURE_VENDOR_DEFAULT_ASSIGNMENT",
  "FEATURE_VENDOR_SELF_SERVICE",
  "VENDOR_NOTIFICATIONS_ENABLED",
  "CUSTOMER_NOTIFICATIONS_ENABLED",
  "SMTP_SECURE",
  "SMTP_REQUIRE_TLS",
  "LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE",
];

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const readOptionalEnv = (key) =>
  (process.env[key] ?? "").trim();

const validateBooleanEnv = (key) => {
  const value = readOptionalEnv(key);

  if (
    value !== "" &&
    !BOOLEAN_VALUES.has(value.toLowerCase())
  ) {
    throw new Error(
      `${key} must be one of true/false, 1/0, yes/no or on/off.`
    );
  }
};

const validateIntegerRangeEnv = (key, min, max) => {
  const value = readOptionalEnv(key);

  if (value === "") {
    return;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `${key} must be a whole number between ${min} and ${max}.`
    );
  }
};

const validateOptionalEmailEnv = (key) => {
  const value = readOptionalEnv(key);

  if (value !== "" && !EMAIL_PATTERN.test(value)) {
    throw new Error(`${key} must be a valid email address.`);
  }
};

const validateRateEnv = (key) => {
  const value = readOptionalEnv(key);

  if (value === "") {
    return;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new Error(
      `${key} must be a number between 0 and 1.`
    );
  }
};

const isIntegrationConfigured = (keys) =>
  keys.every((key) => readOptionalEnv(key) !== "");

const validateEnv = () => {
  const missing = REQUIRED_ENV.filter(
    (key) => !process.env[key]?.trim()
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }

  const { JWT_SECRET, CSRF_SECRET, CLIENT_URL } = process.env;
  const isProduction = process.env.NODE_ENV === "production";

  if (Buffer.byteLength(JWT_SECRET, "utf8") < 64) {
    throw new Error("JWT_SECRET must contain at least 64 bytes.");
  }

  if (Buffer.byteLength(CSRF_SECRET, "utf8") < 64) {
    throw new Error("CSRF_SECRET must contain at least 64 bytes.");
  }

  if (JWT_SECRET === CSRF_SECRET) {
    throw new Error("JWT_SECRET and CSRF_SECRET must be different.");
  }

  let clientUrl;

  try {
    clientUrl = new URL(CLIENT_URL);
  } catch {
    throw new Error("CLIENT_URL must be a valid URL.");
  }

  if (isProduction && clientUrl.protocol !== "https:") {
    throw new Error("CLIENT_URL must use HTTPS in production.");
  }

  const localHostnames = new Set([
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "::1",
    "[::1]",
  ]);

  if (
    isProduction &&
    localHostnames.has(clientUrl.hostname.toLowerCase())
  ) {
    throw new Error(
      "CLIENT_URL must use a public domain in production so email verification links work."
    );
  }

  const port = Number(process.env.PORT || 5000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid port between 1 and 65535.");
  }

  const logLevel = readOptionalEnv("LOG_LEVEL");

  if (
    logLevel !== "" &&
    !LOG_LEVELS.has(logLevel.toLowerCase())
  ) {
    throw new Error(
      "LOG_LEVEL must be one of debug, info, warn or error."
    );
  }

  for (const key of BOOLEAN_ENV_KEYS) {
    validateBooleanEnv(key);
  }

  validateIntegerRangeEnv("VENDOR_RETURN_WINDOW_DAYS", 0, 365);
  validateRateEnv("PLATFORM_DEFAULT_COMMISSION_RATE");
  validateIntegerRangeEnv("SMTP_PORT", 1, 65535);
  validateIntegerRangeEnv("MIGRATION_BATCH_SIZE", 1, 1000);
  validateIntegerRangeEnv(
    "ORDER_ITEM_MIGRATION_BATCH_SIZE",
    1,
    1000
  );
  validateIntegerRangeEnv("LEDGER_RECONCILE_BATCH_SIZE", 1, 1000);

  validateOptionalEmailEnv("SMTP_FROM_EMAIL");
  validateOptionalEmailEnv("SMTP_REPLY_TO");

  const smtpConfigured = isIntegrationConfigured(
    SMTP_CONNECTION_ENV
  );
  const cloudinaryConfigured = isIntegrationConfigured(
    CLOUDINARY_ENV
  );

  if (isProduction && !smtpConfigured) {
    const missingKeys = SMTP_CONNECTION_ENV.filter(
      (key) => readOptionalEnv(key) === ""
    );

    throw new Error(
      `Missing required production SMTP environment variables: ${missingKeys.join(", ")}.`
    );
  }

  if (isProduction && !cloudinaryConfigured) {
    const missingKeys = CLOUDINARY_ENV.filter(
      (key) => readOptionalEnv(key) === ""
    );

    throw new Error(
      `Missing required production Cloudinary environment variables: ${missingKeys.join(", ")}.`
    );
  }

  const legacyVendorId = readOptionalEnv("LEGACY_VENDOR_ID");

  if (
    legacyVendorId !== "" &&
    !OBJECT_ID_PATTERN.test(legacyVendorId)
  ) {
    throw new Error(
      "LEGACY_VENDOR_ID must be a valid 24-character MongoDB ObjectId."
    );
  }

  const payoutEncryptionKey = readOptionalEnv("PAYOUT_ENCRYPTION_KEY");

  if (
    payoutEncryptionKey !== "" &&
    !isValidPayoutEncryptionKey(payoutEncryptionKey)
  ) {
    throw new Error(
      "PAYOUT_ENCRYPTION_KEY must be a 32-byte key encoded as 64 hex characters or base64."
    );
  }

  if (isProduction && payoutEncryptionKey === "") {
    throw new Error(
      "PAYOUT_ENCRYPTION_KEY is required in production."
    );
  }
};

validateEnv();

export default validateEnv;
