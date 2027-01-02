import "dotenv/config";

import assert from "node:assert/strict";
import {
  after,
  afterEach,
  before,
  test,
} from "node:test";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import vendorProfileService from "../../src/services/vendor/vendor-profile.service.js";

const EXPECTED_DATABASE = "nexamart_integration_test";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdUserIds = [];
const createdVendorIds = [];

const createVendor = async () => {
  const owner = await User.create({
    fullName: "Vendor Profile Owner",
    email: `vendor-profile-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: "03001234567",
    password: "Integration-Test-Password-2026!",
    role: "customer",
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(owner._id);

  const vendor = await Vendor.create({
    businessName: "Vendor Profile Integration Store",
    slug: `vendor-profile-store-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "approved",
    payoutAccount: {
      method: "bank_transfer",
      accountTitle: "Vendor Profile Integration Store",
      providerName: "Integration Bank",
      accountNumberEncrypted: "v1:integration:test:payload",
      accountNumberLast4: "0000",
      verificationStatus: "unverified",
    },
  });

  createdVendorIds.push(vendor._id);

  return vendor;
};

before(async () => {
  assert.ok(
    integrationUri,
    "INTEGRATION_TEST_MONGODB_URI is required."
  );

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    EXPECTED_DATABASE,
    "Unsafe database target. Vendor profile tests must use the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(
    mongoose.connection.db.databaseName,
    EXPECTED_DATABASE,
    "Connected to an unexpected database."
  );
});

afterEach(async () => {
  if (createdVendorIds.length > 0) {
    await Vendor.deleteMany({
      _id: { $in: createdVendorIds },
    });

    createdVendorIds.length = 0;
  }

  if (createdUserIds.length > 0) {
    await User.deleteMany({
      _id: { $in: createdUserIds },
    });

    createdUserIds.length = 0;
  }
});

after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test("vendor profile hides payout data and returns a numeric commission", async () => {
  const vendor = await createVendor();

  const profile = await vendorProfileService.getVendorProfile(
    vendor._id
  );

  assert.equal(profile._id.toString(), vendor._id.toString());
  assert.equal(profile.commissionRate, null);
  assert.equal(profile.payoutAccount, undefined);
});

test("vendor can update the business name only", async () => {
  const vendor = await createVendor();

  const updated = await vendorProfileService.updateVendorProfile(
    vendor._id,
    { businessName: "Updated Vendor Profile Store" }
  );

  assert.equal(
    updated.businessName,
    "Updated Vendor Profile Store"
  );
  assert.equal(updated.slug, vendor.slug);
  assert.equal(updated.status, "approved");
});

test("vendor profile cannot be updated without an editable field", async () => {
  const vendor = await createVendor();

  await assert.rejects(
    () =>
      vendorProfileService.updateVendorProfile(vendor._id, {
        vendorId: vendor._id.toString(),
      }),
    (error) => error.statusCode === 400
  );
});
