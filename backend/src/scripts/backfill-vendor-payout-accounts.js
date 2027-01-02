import "dotenv/config";

import mongoose from "mongoose";

import {
  encryptPayoutValue,
  getAccountLast4,
  isValidPayoutEncryptionKey,
} from "../utils/payoutCrypto.js";

const MIGRATION_KEY = "2026-12-vendor-payout-account-encryption";
const DRY_RUN = process.argv.includes("--dry-run");
const DEFAULT_BATCH_SIZE = 250;
const ACCOUNT_NUMBER_PATTERN = /^[A-Za-z0-9\s-]{4,34}$/;
const SUPPORTED_METHODS = new Set([
  "bank_transfer",
  "easypaisa",
  "jazzcash",
]);

const getBatchSize = () => {
  const value = Number(
    process.env.MIGRATION_BATCH_SIZE || DEFAULT_BATCH_SIZE
  );

  if (!Number.isSafeInteger(value) || value < 1 || value > 1000) {
    throw new Error(
      "MIGRATION_BATCH_SIZE must be a whole number between 1 and 1000."
    );
  }

  return value;
};

const getLegacyPayoutAccountFilter = () => ({
  "payoutAccount.accountNumber": { $exists: true, $type: "string" },
  "payoutAccount.accountNumberEncrypted": { $exists: false },
});

const normalizeLegacyAccount = (vendor) => {
  const legacy = vendor.payoutAccount || {};
  const accountNumber = String(legacy.accountNumber ?? "").trim();

  if (!ACCOUNT_NUMBER_PATTERN.test(accountNumber)) {
    return null;
  }

  const method = SUPPORTED_METHODS.has(legacy.method)
    ? legacy.method
    : "bank_transfer";
  const providerName =
    String(legacy.providerName || legacy.bankName || "").trim() ||
    "Bank";
  const accountTitle =
    String(legacy.accountTitle || "").trim() ||
    String(vendor.businessName || "").trim() ||
    "Vendor account";

  return {
    method,
    accountTitle,
    providerName,
    accountNumber,
  };
};

const buildUpdate = (account, timestamp) => ({
  $set: {
    payoutAccount: {
      method: account.method,
      accountTitle: account.accountTitle,
      providerName: account.providerName,
      accountNumberEncrypted: encryptPayoutValue(
        account.accountNumber
      ),
      accountNumberLast4: getAccountLast4(account.accountNumber),
      verificationStatus: "unverified",
      verifiedAt: null,
      verifiedBy: null,
      updatedAt: timestamp,
      updatedBy: null,
    },
    updatedAt: timestamp,
  },
});

const flushOperations = async ({
  vendorsCollection,
  operations,
}) => {
  if (operations.length === 0) return 0;

  const result = await vendorsCollection.bulkWrite(operations, {
    ordered: false,
  });

  operations.length = 0;

  return result.modifiedCount;
};

const migrateVendorPayoutAccounts = async () => {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured.");
  }

  if (!isValidPayoutEncryptionKey(process.env.PAYOUT_ENCRYPTION_KEY)) {
    throw new Error(
      "PAYOUT_ENCRYPTION_KEY must be a 32-byte key encoded as 64 hex characters or base64."
    );
  }

  const batchSize = getBatchSize();

  await mongoose.connect(process.env.MONGODB_URI);

  try {
    const vendorsCollection =
      mongoose.connection.collection("vendors");
    const migrationCollection =
      mongoose.connection.collection("nexamart_migrations");

    const totalVendors = await vendorsCollection.countDocuments({});
    const legacyCount = await vendorsCollection.countDocuments(
      getLegacyPayoutAccountFilter()
    );

    const summary = {
      success: true,
      dryRun: DRY_RUN,
      noChangesMade: DRY_RUN,
      migration: MIGRATION_KEY,
      totalVendors,
      legacyPayoutAccountsFound: legacyCount,
      migrated: 0,
      invalidSkipped: 0,
      batchesCompleted: 0,
    };

    if (DRY_RUN) {
      const cursor = vendorsCollection
        .find(getLegacyPayoutAccountFilter(), {
          projection: { _id: 1, businessName: 1, payoutAccount: 1 },
        })
        .batchSize(batchSize);

      for await (const vendor of cursor) {
        if (normalizeLegacyAccount(vendor)) {
          summary.migrated += 1;
        } else {
          summary.invalidSkipped += 1;
        }
      }

      console.log(JSON.stringify(summary, null, 2));
      return;
    }

    if (legacyCount === 0) {
      console.log(JSON.stringify(summary, null, 2));
      return;
    }

    const cursor = vendorsCollection
      .find(getLegacyPayoutAccountFilter(), {
        projection: { _id: 1, businessName: 1, payoutAccount: 1 },
      })
      .batchSize(batchSize);
    const operations = [];
    const timestamp = new Date();

    for await (const vendor of cursor) {
      const account = normalizeLegacyAccount(vendor);

      if (!account) {
        summary.invalidSkipped += 1;
        continue;
      }

      operations.push({
        updateOne: {
          filter: { _id: vendor._id },
          update: buildUpdate(account, timestamp),
        },
      });

      if (operations.length >= batchSize) {
        summary.migrated += await flushOperations({
          vendorsCollection,
          operations,
        });
        summary.batchesCompleted += 1;
        console.log(
          `Batch ${summary.batchesCompleted}: ${summary.migrated} payout accounts migrated so far.`
        );
      }
    }

    if (operations.length > 0) {
      summary.migrated += await flushOperations({
        vendorsCollection,
        operations,
      });
      summary.batchesCompleted += 1;
    }

    const remainingLegacy = await vendorsCollection.countDocuments(
      getLegacyPayoutAccountFilter()
    );
    const completedAt = new Date();

    await migrationCollection.updateOne(
      { _id: MIGRATION_KEY },
      {
        $set: {
          state: "completed",
          legacyPayoutAccountsFound: legacyCount,
          migrated: summary.migrated,
          invalidSkipped: summary.invalidSkipped,
          remainingLegacy,
          completedAt,
          updatedAt: completedAt,
        },
        $setOnInsert: {
          startedAt: timestamp,
        },
      },
      { upsert: true }
    );

    summary.remainingLegacy = remainingLegacy;
    summary.completedAt = completedAt;

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await mongoose.disconnect();
  }
};

migrateVendorPayoutAccounts().catch(async (error) => {
  console.error(
    "Vendor payout account migration failed:",
    error instanceof Error ? error.message : String(error)
  );

  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } catch (disconnectError) {
    console.error(
      "Database disconnect failed:",
      disconnectError instanceof Error
        ? disconnectError.message
        : String(disconnectError)
    );
  }

  process.exitCode = 1;
});
