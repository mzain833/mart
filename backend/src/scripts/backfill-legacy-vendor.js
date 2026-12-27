
import "dotenv/config";

import mongoose from "mongoose";

import User from "../models/user/User.model.js";
import Vendor from "../models/vendor/Vendor.Model.js";

const MIGRATION_KEY = "2026-12-legacy-vendor-product-backfill";
const DRY_RUN = process.argv.includes("--dry-run");

const LEGACY_VENDOR = Object.freeze({
  businessName: "NexaMart Legacy Catalog",
  slug: "nexamart-legacy",
  commissionRate: "0",
});

const DEFAULT_BATCH_SIZE = 250;

const getBatchSize = () => {
  const value = Number(process.env.MIGRATION_BATCH_SIZE || DEFAULT_BATCH_SIZE);

  if (!Number.isSafeInteger(value) || value < 1 || value > 2000) {
    throw new Error("MIGRATION_BATCH_SIZE must be between 1 and 2000.");
  }

  return value;
};

const getActiveAdmin = async () => {
  const admins = await User.find({ role: "admin" })
    .select("_id email isActive")
    .lean();

  if (admins.length !== 1) {
    throw new Error(
      `Expected exactly one admin account; found ${admins.length}. Migration aborted.`
    );
  }

  if (!admins[0].isActive) {
    throw new Error("The existing admin account is inactive. Migration aborted.");
  }

  return admins[0];
};

const validateExistingLegacyVendor = (vendor, adminId) => {
  const validOwner = vendor.ownerId.equals(adminId);
  const validCommission =
    Number(vendor.commissionRate.toString()) === 0;

  if (
    !validOwner ||
    vendor.status !== "approved" ||
    !validCommission
  ) {
    throw new Error(
      "An incompatible vendor already uses the legacy vendor slug. Manual review is required."
    );
  }

  return vendor;
};

const findCompatibleLegacyVendor = async (adminId) => {
  const vendor = await Vendor.findOne({
    slug: LEGACY_VENDOR.slug,
  }).select("_id ownerId status commissionRate");

  if (!vendor) {
    return null;
  }

  return validateExistingLegacyVendor(vendor, adminId);
};

const getOrCreateLegacyVendor = async (adminId) => {
  let vendor = await findCompatibleLegacyVendor(adminId);

  if (vendor) {
    return vendor;
  }

  try {
    vendor = await Vendor.create({
      businessName: LEGACY_VENDOR.businessName,
      slug: LEGACY_VENDOR.slug,
      ownerId: adminId,
      status: "approved",
      commissionRate: mongoose.Types.Decimal128.fromString(
        LEGACY_VENDOR.commissionRate
      ),
    });

    return vendor;
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    vendor = await findCompatibleLegacyVendor(adminId);

    if (!vendor) {
      throw new Error(
        "Legacy vendor creation encountered a conflicting record."
      );
    }

    return vendor;
  }
};

const getUnassignedProductFilter = () => ({
  $or: [
    { vendorId: { $exists: false } },
    { vendorId: null },
  ],
});

const migrateBatch = async ({
  productsCollection,
  migrationCollection,
  vendorId,
  documents,
  batchNumber,
}) => {
  if (documents.length === 0) {
    return 0;
  }

  const timestamp = new Date();

  const operations = documents.map((product) => ({
    updateOne: {
      filter: {
        _id: product._id,
        ...getUnassignedProductFilter(),
      },
      update: {
        $set: {
          vendorId,
          approvalStatus: "approved",
          updatedAt: timestamp,
        },
      },
    },
  }));

  const result = await productsCollection.bulkWrite(operations, {
    ordered: true,
  });

  await migrationCollection.updateOne(
    { _id: MIGRATION_KEY },
    {
      $set: {
        state: "running",
        lastProcessedId: documents.at(-1)._id,
        updatedAt: timestamp,
      },
      $inc: {
        batchesCompleted: 1,
        productsAssigned: result.modifiedCount,
      },
      $setOnInsert: {
        startedAt: timestamp,
      },
    },
    { upsert: true }
  );

  console.log(
    `Batch ${batchNumber}: ${result.modifiedCount} products assigned.`
  );

  return result.modifiedCount;
};

const runBackfill = async ({
  productsCollection,
  migrationCollection,
  vendorId,
  batchSize,
}) => {
  const migrationState = await migrationCollection.findOne({
    _id: MIGRATION_KEY,
  });

  let lastProcessedId = migrationState?.lastProcessedId ?? null;
  let batchNumber = migrationState?.batchesCompleted ?? 0;

  while (true) {
    const filter = getUnassignedProductFilter();

    if (lastProcessedId) {
      filter._id = { $gt: lastProcessedId };
    }

    const documents = await productsCollection
      .find(filter, {
        projection: { _id: 1 },
      })
      .sort({ _id: 1 })
      .limit(batchSize)
      .toArray();

    if (documents.length === 0) {
      break;
    }

    batchNumber += 1;

    await migrateBatch({
      productsCollection,
      migrationCollection,
      vendorId,
      documents,
      batchNumber,
    });

    lastProcessedId = documents.at(-1)._id;
  }

  // Final sweep catches records inserted or missed behind the checkpoint.
  // Product writes must remain paused until this migration is verified.
  let reconciliationBatch = 0;

  while (true) {
    const documents = await productsCollection
      .find(getUnassignedProductFilter(), {
        projection: { _id: 1 },
      })
      .sort({ _id: 1 })
      .limit(batchSize)
      .toArray();

    if (documents.length === 0) {
      break;
    }

    reconciliationBatch += 1;
    batchNumber += 1;

    await migrateBatch({
      productsCollection,
      migrationCollection,
      vendorId,
      documents,
      batchNumber,
    });
  }

  return {
    batchesCompleted: batchNumber,
    reconciliationBatches: reconciliationBatch,
  };
};

const migrateLegacyProducts = async () => {
  if (process.env.LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE !== "true") {
    throw new Error(
      "Pause product writes, then set LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE=true."
    );
  }

  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured.");
  }

  const batchSize = getBatchSize();

  await mongoose.connect(process.env.MONGODB_URI);

  try {
    const admin = await getActiveAdmin();

    const productsCollection =
      mongoose.connection.collection("products");

    const migrationCollection =
      mongoose.connection.collection("nexamart_migrations");

    const invalidLegacyProducts = await productsCollection.countDocuments({
      ...getUnassignedProductFilter(),
      sku: { $in: [null, ""] },
    });

    if (invalidLegacyProducts > 0) {
      throw new Error(
        `${invalidLegacyProducts} unassigned products have missing or empty SKUs. Fix these records before migration.`
      );
    }

    const existingLegacyVendor = DRY_RUN
      ? await findCompatibleLegacyVendor(admin._id)
      : null;

    const initialUnassignedCount =
      await productsCollection.countDocuments(
        getUnassignedProductFilter()
      );

    if (DRY_RUN) {
      const assignedLegacyProducts = existingLegacyVendor
        ? await productsCollection.countDocuments({
            vendorId: existingLegacyVendor._id,
          })
        : 0;

      console.log(
        JSON.stringify(
          {
            success: true,
            dryRun: true,
            noChangesMade: true,
            migration: MIGRATION_KEY,
            legacyVendorId: existingLegacyVendor
              ? String(existingLegacyVendor._id)
              : null,
            legacyVendorWouldBeCreated: !existingLegacyVendor,
            adminOwner: admin.email,
            batchSize,
            initialUnassignedCount,
            assignedLegacyProducts,
            estimatedBatches: Math.ceil(
              initialUnassignedCount / batchSize
            ),
          },
          null,
          2
        )
      );

      return;
    }

    const legacyVendor = await getOrCreateLegacyVendor(admin._id);

    console.log("Legacy vendor verified:", legacyVendor._id.toString());
    console.log("Admin owner:", admin.email);
    console.log("Batch size:", batchSize);

    const migrationResult = await runBackfill({
      productsCollection,
      migrationCollection,
      vendorId: legacyVendor._id,
      batchSize,
    });

    const remainingUnassigned =
      await productsCollection.countDocuments(
        getUnassignedProductFilter()
      );

    const assignedLegacyProducts =
      await productsCollection.countDocuments({
        vendorId: legacyVendor._id,
      });

    if (remainingUnassigned !== 0) {
      throw new Error(
        `${remainingUnassigned} products remain unassigned. Migration cannot be completed.`
      );
    }

    const completedAt = new Date();

    await migrationCollection.updateOne(
      { _id: MIGRATION_KEY },
      {
        $set: {
          state: "completed",
          legacyVendorId: legacyVendor._id,
          adminOwnerId: admin._id,
          initialUnassignedCount,
          assignedLegacyProducts,
          remainingUnassigned,
          completedAt,
          updatedAt: completedAt,
        },
      },
      { upsert: true }
    );

    console.log(
      JSON.stringify(
        {
          success: true,
          migration: MIGRATION_KEY,
          legacyVendorId: legacyVendor._id,
          adminOwner: admin.email,
          initialUnassignedCount,
          assignedLegacyProducts,
          remainingUnassigned,
          ...migrationResult,
          completedAt,
        },
        null,
        2
      )
    );
  } finally {
    await mongoose.disconnect();
  }
};

migrateLegacyProducts().catch(async (error) => {
  console.error("Legacy vendor migration failed:", error.message);

  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } catch (disconnectError) {
    console.error("Database disconnect failed:", disconnectError.message);
  }

  process.exitCode = 1;
});
