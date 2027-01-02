
import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";

import {
  COMMISSION_SOURCES,
  normalizeCommissionRate,
  resolveCommissionRate,
} from "../../src/utils/commission.js";
import {
  DEFAULT_PLATFORM_COMMISSION_RATE,
  parsePlatformDefaultCommissionRate,
} from "../../src/config/commission.js";

const PLATFORM_DEFAULT = 0.1;

test("vendor rate takes precedence over category and platform default", () => {
  const resolved = resolveCommissionRate({
    vendorRate: 0.25,
    categoryRate: 0.15,
    platformDefaultRate: PLATFORM_DEFAULT,
  });

  assert.deepEqual(resolved, {
    rate: 0.25,
    source: COMMISSION_SOURCES.VENDOR,
  });
});

test("explicit zero vendor rate overrides category and platform default", () => {
  const resolved = resolveCommissionRate({
    vendorRate: 0,
    categoryRate: 0.15,
    platformDefaultRate: PLATFORM_DEFAULT,
  });

  assert.deepEqual(resolved, {
    rate: 0,
    source: COMMISSION_SOURCES.VENDOR,
  });
});

test("category rate applies when vendor rate is unset", () => {
  const resolved = resolveCommissionRate({
    vendorRate: null,
    categoryRate: 0.12,
    platformDefaultRate: PLATFORM_DEFAULT,
  });

  assert.deepEqual(resolved, {
    rate: 0.12,
    source: COMMISSION_SOURCES.CATEGORY,
  });
});

test("explicit zero category rate overrides platform default", () => {
  const resolved = resolveCommissionRate({
    vendorRate: undefined,
    categoryRate: 0,
    platformDefaultRate: PLATFORM_DEFAULT,
  });

  assert.deepEqual(resolved, {
    rate: 0,
    source: COMMISSION_SOURCES.CATEGORY,
  });
});

test("platform default applies when vendor and category rates are unset", () => {
  const resolved = resolveCommissionRate({
    vendorRate: null,
    categoryRate: null,
    platformDefaultRate: PLATFORM_DEFAULT,
  });

  assert.deepEqual(resolved, {
    rate: PLATFORM_DEFAULT,
    source: COMMISSION_SOURCES.PLATFORM_DEFAULT,
  });
});

test("rate normalization preserves null and accepts Decimal128 values", () => {
  assert.equal(normalizeCommissionRate(null), null);
  assert.equal(normalizeCommissionRate(undefined), null);
  assert.equal(normalizeCommissionRate(""), null);
  assert.equal(
    normalizeCommissionRate(
      mongoose.Types.Decimal128.fromString("0.15")
    ),
    0.15
  );
  assert.equal(normalizeCommissionRate("0"), 0);
});

test("invalid commission rates are rejected", () => {
  for (const value of [-0.01, 1.01, "abc", Infinity]) {
    assert.throws(() => normalizeCommissionRate(value));
  }

  assert.throws(() =>
    resolveCommissionRate({
      vendorRate: null,
      categoryRate: null,
      platformDefaultRate: null,
    })
  );
});

test("platform default parser falls back and validates the range", () => {
  assert.equal(
    parsePlatformDefaultCommissionRate(undefined),
    DEFAULT_PLATFORM_COMMISSION_RATE
  );
  assert.equal(parsePlatformDefaultCommissionRate(""), 0.1);
  assert.equal(parsePlatformDefaultCommissionRate("0.075"), 0.075);
  assert.equal(parsePlatformDefaultCommissionRate("0"), 0);
  assert.equal(parsePlatformDefaultCommissionRate("1"), 1);

  assert.throws(() => parsePlatformDefaultCommissionRate("1.5"));
  assert.throws(() => parsePlatformDefaultCommissionRate("-0.1"));
  assert.throws(() => parsePlatformDefaultCommissionRate("abc"));
});
