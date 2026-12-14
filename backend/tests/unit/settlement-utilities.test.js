import { test } from "node:test";
import assert from "node:assert/strict";

import { roundMoney, decimalToNumber, isFiniteMoney } from "../../src/utils/money.js";
import settlement, {
  DEFAULT_RETURN_WINDOW_DAYS,
  getAvailableAt,
} from "../../src/config/settlement.js";
import { createRequestFingerprint, isValidIdempotencyKey } from "../../src/utils/idempotency.js";

test("roundMoney rounds to two decimals", () => {
  assert.strictEqual(roundMoney(10.005), 10.01);
  assert.strictEqual(roundMoney(10.004), 10);
  assert.strictEqual(roundMoney(0), 0);
  assert.strictEqual(roundMoney(123.456), 123.46);
});

test("decimalToNumber normalizes Decimal128-like values", () => {
  assert.strictEqual(decimalToNumber(null), 0);
  assert.strictEqual(decimalToNumber(undefined), 0);
  assert.strictEqual(decimalToNumber(5), 5);
  assert.strictEqual(decimalToNumber("5.25"), 5.25);
  assert.strictEqual(decimalToNumber({ toString: () => "3.5" }), 3.5);
});

test("isFiniteMoney rejects negative and non-finite", () => {
  assert.ok(isFiniteMoney(0));
  assert.ok(isFiniteMoney(10.5));
  assert.ok(!isFiniteMoney(-1));
  assert.ok(!isFiniteMoney(Infinity));
  assert.ok(!isFiniteMoney(NaN));
});

test("settlement defaults", () => {
  assert.strictEqual(settlement.currency, "PKR");
  assert.strictEqual(DEFAULT_RETURN_WINDOW_DAYS, 7);
});

test("getAvailableAt adds the return window", () => {
  const deliveredAt = new Date("2026-12-01T10:00:00Z");
  const availableAt = getAvailableAt(deliveredAt);

  assert.ok(availableAt > deliveredAt);
  const diffDays = (availableAt - deliveredAt) / (24 * 60 * 60 * 1000);
  assert.strictEqual(diffDays, DEFAULT_RETURN_WINDOW_DAYS);
});

test("createRequestFingerprint is deterministic for identical input", () => {
  const a = createRequestFingerprint({ x: 1, y: "z" });
  const b = createRequestFingerprint({ x: 1, y: "z" });
  assert.strictEqual(a, b);
  assert.strictEqual(a.length, 64);
});

test("isValidIdempotencyKey validates shape", () => {
  assert.ok(isValidIdempotencyKey("abcd1234-efgh-5678"));
  assert.ok(!isValidIdempotencyKey("short"));
  assert.ok(!isValidIdempotencyKey(""));
  assert.ok(!isValidIdempotencyKey(null));
  assert.ok(!isValidIdempotencyKey("bad!char"));
});
