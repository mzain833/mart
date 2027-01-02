import crypto from "node:crypto";

import ApiError from "./ApiError.js";
import { HTTP_STATUS } from "../constants/index.js";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const HEX_KEY_PATTERN = /^[a-f\d]{64}$/i;

const decodeEncryptionKey = (rawKey) => {
  const value = String(rawKey ?? "").trim();

  if (!value) {
    return null;
  }

  if (HEX_KEY_PATTERN.test(value)) {
    return Buffer.from(value, "hex");
  }

  const base64Buffer = Buffer.from(value, "base64");

  if (
    base64Buffer.length === KEY_BYTES &&
    base64Buffer.toString("base64").replace(/=+$/, "") ===
      value.replace(/=+$/, "")
  ) {
    return base64Buffer;
  }

  return null;
};

const isValidPayoutEncryptionKey = (rawKey) =>
  decodeEncryptionKey(rawKey) !== null;

const getEncryptionKey = () => {
  const key = decodeEncryptionKey(process.env.PAYOUT_ENCRYPTION_KEY);

  if (!key) {
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "Payout account encryption is not configured on this server."
    );
  }

  return key;
};

const encryptPayoutValue = (plaintext) => {
  const normalized = String(plaintext ?? "").trim();

  if (!normalized) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Account number is required."
    );
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(normalized, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
};

const INVALID_STORED_PAYLOAD_MESSAGE =
  "Stored payout account data is invalid.";

const parseBase64Segment = (value) => {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      INVALID_STORED_PAYLOAD_MESSAGE
    );
  }

  const buffer = Buffer.from(value, "base64");

  if (buffer.toString("base64").replace(/=+$/, "") !== value.replace(/=+$/, "")) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      INVALID_STORED_PAYLOAD_MESSAGE
    );
  }

  return buffer;
};

const decryptPayoutValue = (payload) => {
  const raw = String(payload ?? "").trim();
  const parts = raw.split(":");

  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      INVALID_STORED_PAYLOAD_MESSAGE
    );
  }

  const key = getEncryptionKey();
  const iv = parseBase64Segment(parts[1]);
  const authTag = parseBase64Segment(parts[2]);
  const ciphertext = parseBase64Segment(parts[3]);

  if (iv.length !== IV_BYTES || authTag.length !== 16) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      INVALID_STORED_PAYLOAD_MESSAGE
    );
  }

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      INVALID_STORED_PAYLOAD_MESSAGE
    );
  }
};

const getAccountLast4 = (accountNumber) => {
  const compact = String(accountNumber ?? "")
    .replace(/[\s-]+/g, "")
    .trim();

  return compact.slice(-4);
};

const maskAccountNumber = (last4) => {
  const suffix = String(last4 ?? "").trim();

  if (!suffix) {
    return "****";
  }

  return `****${suffix}`;
};

export {
  decodeEncryptionKey,
  decryptPayoutValue,
  encryptPayoutValue,
  getAccountLast4,
  isValidPayoutEncryptionKey,
  maskAccountNumber,
};
