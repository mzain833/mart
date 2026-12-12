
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
import vendorLifecycleService from "../../src/services/vendor/vendor-lifecycle.service.js";
import vendorService from "../../src/services/vendor/vendor.service.js";

const EXPECTED_DATABASE = "nexamart_integration_test";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdVendorIds = [];
const createdUserIds = [];

const adminId = new mongoose.Types.ObjectId();

const createOwner = async () => {
  const owner = await User.create({
    fullName: "Vendor Lifecycle Owner",
    email: `vendor-lifecycle-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: "03001234567",
    password: "Integration-Test-Password-2026!",
    role: "customer",
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(owner._id);

  return owner;
};

const createVendor = async (status = "pending") => {
  const owner = await createOwner();

  const vendor = await Vendor.create({
    businessName: "NexaMart Integration Vendor",
    slug: `integration-vendor-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status,
  });

  createdVendorIds.push(vendor._id);

  return vendor;
};

const transitionVendor = (vendorId, targetStatus, reason) =>
  vendorLifecycleService.transitionVendorStatus({
    vendorId,
    targetStatus,
    changedBy: adminId,
    reason,
  });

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
    "Unsafe database target. Vendor tests must use the dedicated integration database."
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

test("pending vendor can be approved with an audit record", async () => {
  const vendor = await createVendor();

  const updatedVendor = await transitionVendor(
    vendor._id,
    "approved",
    "Business verification completed."
  );

  assert.equal(updatedVendor.status, "approved");
  assert.equal(updatedVendor.statusHistory.length, 1);

  const history = updatedVendor.statusHistory[0];

  assert.equal(history.previousStatus, "pending");
  assert.equal(history.status, "approved");
  assert.equal(history.changedBy.toString(), adminId.toString());
  assert.equal(history.reason, "Business verification completed.");
  assert.ok(history.changedAt instanceof Date);

  const persistedVendor = await Vendor.findById(vendor._id);

  assert.equal(persistedVendor.status, "approved");
  assert.equal(persistedVendor.statusHistory.length, 1);
});

test("pending vendor can be rejected with an audit record", async () => {
  const vendor = await createVendor();

  const updatedVendor = await transitionVendor(
    vendor._id,
    "rejected",
    "Business documents could not be verified."
  );

  assert.equal(updatedVendor.status, "rejected");
  assert.equal(updatedVendor.statusHistory.length, 1);
  assert.equal(
    updatedVendor.statusHistory[0].previousStatus,
    "pending"
  );
  assert.equal(
    updatedVendor.statusHistory[0].changedBy.toString(),
    adminId.toString()
  );
});

test("rejected vendor cannot be approved directly", async () => {
  const vendor = await createVendor("rejected");

  await assert.rejects(
    () =>
      transitionVendor(
        vendor._id,
        "approved",
        "Attempted direct reapproval."
      ),
    (error) => error.statusCode === 409
  );

  const persistedVendor = await Vendor.findById(vendor._id);

  assert.equal(persistedVendor.status, "rejected");
  assert.equal(persistedVendor.statusHistory.length, 0);
});

test("approved vendor can be suspended and reactivated", async () => {
  const vendor = await createVendor("approved");

  const suspendedVendor = await transitionVendor(
    vendor._id,
    "suspended",
    "Policy compliance review required."
  );

  assert.equal(suspendedVendor.status, "suspended");

  const reactivatedVendor = await transitionVendor(
    vendor._id,
    "approved",
    "Compliance review successfully completed."
  );

  assert.equal(reactivatedVendor.status, "approved");
  assert.equal(reactivatedVendor.statusHistory.length, 2);

  assert.equal(
    reactivatedVendor.statusHistory[0].previousStatus,
    "approved"
  );

  assert.equal(
    reactivatedVendor.statusHistory[1].previousStatus,
    "suspended"
  );
});

test("approval grants the vendor role and rejection releases the owner account", async () => {
  const approvedVendor = await createVendor();

  await transitionVendor(
    approvedVendor._id,
    "approved",
    "Business verification completed."
  );

  let owner = await User.findById(approvedVendor.ownerId);

  assert.equal(owner.role, "vendor");
  assert.equal(
    owner.vendorId.toString(),
    approvedVendor._id.toString()
  );

  await transitionVendor(
    approvedVendor._id,
    "suspended",
    "Policy compliance review required."
  );

  owner = await User.findById(approvedVendor.ownerId);

  assert.equal(
    owner.role,
    "vendor",
    "Suspension must keep the vendor role so the vendor can be reactivated."
  );

  const rejectedVendor = await createVendor();

  // Simulate an applicant upgraded by the previous application flow, where
  // the role was granted before approval.
  await User.updateOne(
    { _id: rejectedVendor.ownerId },
    {
      $set: {
        role: "vendor",
        vendorId: rejectedVendor._id,
      },
    }
  );

  await transitionVendor(
    rejectedVendor._id,
    "rejected",
    "Business documents could not be verified."
  );

  owner = await User.findById(rejectedVendor.ownerId);

  assert.equal(
    owner.role,
    "customer",
    "A rejected applicant must return to the customer role."
  );
  assert.equal(
    owner.vendorId,
    null,
    "A rejected applicant must not keep a vendor scope."
  );
});

test("only one conflicting concurrent vendor decision succeeds", async () => {
  const vendor = await createVendor();

  const results = await Promise.allSettled([
    transitionVendor(
      vendor._id,
      "approved",
      "Concurrent approval decision."
    ),
    transitionVendor(
      vendor._id,
      "rejected",
      "Concurrent rejection decision."
    ),
  ]);

  const successfulResults = results.filter(
    (result) => result.status === "fulfilled"
  );

  const failedResults = results.filter(
    (result) => result.status === "rejected"
  );

  assert.equal(
    successfulResults.length,
    1,
    "Exactly one concurrent decision must succeed."
  );

  assert.equal(
    failedResults.length,
    1,
    "Exactly one concurrent decision must fail."
  );

  assert.equal(
    failedResults[0].reason.statusCode,
    409,
    "The losing concurrent decision must return a conflict."
  );

  const persistedVendor = await Vendor.findById(vendor._id);

  assert.ok(["approved", "rejected"].includes(persistedVendor.status));
  assert.equal(
    persistedVendor.statusHistory.length,
    1,
    "Only the successful decision may be recorded."
  );
});

test("a rejected vendor application can be corrected and resubmitted", async () => {
  const owner = await createOwner();

  const rejectedVendor = await Vendor.create({
    businessName: "Rejected Integration Vendor",
    slug: `rejected-integration-vendor-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "rejected",
  });

  createdVendorIds.push(rejectedVendor._id);

  const resubmitted = await vendorService.createVendorApplication({
    userId: owner._id,
    businessName: "Corrected Integration Vendor",
  });

  assert.equal(resubmitted.status, "pending");
  assert.equal(
    resubmitted.businessName,
    "Corrected Integration Vendor"
  );
  assert.equal(resubmitted.statusHistory.length, 1);
  assert.equal(
    resubmitted.statusHistory[0].previousStatus,
    "rejected"
  );
  assert.equal(resubmitted.statusHistory[0].status, "pending");

  const vendorCount = await Vendor.countDocuments({
    ownerId: owner._id,
  });

  assert.equal(
    vendorCount,
    1,
    "Resubmission must reuse the existing vendor record."
  );
});

