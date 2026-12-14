import { createHash } from "node:crypto";

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

const isValidIdempotencyKey = (value) =>
  typeof value === "string" && IDEMPOTENCY_KEY_PATTERN.test(value);

const createRequestFingerprint = (payload) =>
  createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");

export {
  IDEMPOTENCY_KEY_PATTERN,
  createRequestFingerprint,
  isValidIdempotencyKey,
};
