
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import Vendor from "../../src/models/vendor/Vendor.Model.js";

const createValidVendor = (overrides = {}) => ({
  businessName: "NexaMart Test Vendor",
  slug: `nexamart-test-${new mongoose.Types.ObjectId()}`,
  ownerId: new mongoose.Types.ObjectId(),
  ...overrides,
});

test("Vendor defaults to pending with no commission override", async () => {
  const vendor = new Vendor(createValidVendor());

  await vendor.validate();

  assert.equal(vendor.status, "pending");
  assert.equal(vendor.commissionRate, null);
  assert.ok(Array.isArray(vendor.statusHistory));
});

test("Vendor accepts an explicit zero commission override", async () => {
  const vendor = new Vendor(
    createValidVendor({ commissionRate: "0" })
  );

  await vendor.validate();

  assert.equal(Number(vendor.commissionRate.toString()), 0);
});

test("Vendor accepts all defined lifecycle statuses", async (t) => {
  const statuses = [
    "pending",
    "approved",
    "rejected",
    "suspended",
  ];

  for (const status of statuses) {
    await t.test(`accepts status: ${status}`, async () => {
      const vendor = new Vendor(createValidVendor({ status }));

      await vendor.validate();

      assert.equal(vendor.status, status);
    });
  }
});

test("Vendor rejects an unsupported lifecycle status", async () => {
  const vendor = new Vendor(
    createValidVendor({ status: "deleted" })
  );

  await assert.rejects(
    () => vendor.validate(),
    (error) => error.name === "ValidationError"
  );
});

test("Vendor rejects commission rates above 1", async () => {
  const vendor = new Vendor(
    createValidVendor({ commissionRate: "1.25" })
  );

  await assert.rejects(
    () => vendor.validate(),
    (error) => error.name === "ValidationError"
  );
});

test("Vendor rejects negative commission rates", async () => {
  const vendor = new Vendor(
    createValidVendor({ commissionRate: "-0.10" })
  );

  await assert.rejects(
    () => vendor.validate(),
    (error) => error.name === "ValidationError"
  );
});

test("Vendor requires an owner", async () => {
  const vendor = new Vendor(
    createValidVendor({ ownerId: undefined })
  );

  await assert.rejects(
    () => vendor.validate(),
    (error) => error.name === "ValidationError"
  );
});
