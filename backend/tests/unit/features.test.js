
import assert from "node:assert/strict";
import { test } from "node:test";

import features, { parseBooleanFlag } from "../../src/config/features.js";

test("feature flags accept common truthy and falsy values", () => {
  for (const value of ["1", "true", "TRUE", "yes", "on", true]) {
    assert.equal(parseBooleanFlag(value, false), true);
  }

  for (const value of ["0", "false", "FALSE", "no", "off", false]) {
    assert.equal(parseBooleanFlag(value, true), false);
  }
});

test("feature flags fall back for missing or unknown values", () => {
  assert.equal(parseBooleanFlag(undefined, true), true);
  assert.equal(parseBooleanFlag(null, true), true);
  assert.equal(parseBooleanFlag("", true), true);
  assert.equal(parseBooleanFlag("maybe", true), true);
  assert.equal(parseBooleanFlag("maybe", false), false);
});

test("marketplace rollout flags are boolean", () => {
  assert.equal(typeof features.vendorPublicVisibility, "boolean");
  assert.equal(typeof features.vendorDefaultAssignment, "boolean");
  assert.equal(typeof features.vendorSelfService, "boolean");
});
