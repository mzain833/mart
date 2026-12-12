
import "dotenv/config";

import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

const EXPECTED_DATABASE = "nexamart_integration_test";

const INTEGRATION_TEST_URI =
  process.env.INTEGRATION_TEST_MONGODB_URI;

test("integration tests connect exclusively to the dedicated database", async () => {
  assert.ok(
    INTEGRATION_TEST_URI,
    "INTEGRATION_TEST_MONGODB_URI is missing from backend/.env"
  );

  let databaseName;

  try {
    const parsedUri = new URL(INTEGRATION_TEST_URI);

    databaseName = decodeURIComponent(
      parsedUri.pathname.replace(/^\/+/, "")
    );
  } catch {
    assert.fail("Integration MongoDB URI is invalid.");
  }

  assert.equal(
    databaseName,
    EXPECTED_DATABASE,
    "Unsafe database target. Tests must never use the existing test database."
  );

  try {
    await mongoose.connect(INTEGRATION_TEST_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });

    const database = mongoose.connection.db;

    assert.ok(database, "MongoDB database connection is unavailable.");

    assert.equal(
      database.databaseName,
      EXPECTED_DATABASE,
      "Connected database does not match the dedicated integration database."
    );

    const [pingResult, topology] = await Promise.all([
      database.admin().command({ ping: 1 }),
      database.admin().command({ hello: 1 }),
    ]);

    assert.equal(pingResult.ok, 1, "MongoDB ping failed.");

    assert.ok(
      topology.setName,
      "MongoDB replica set is required for transaction integration tests."
    );

    assert.equal(
      topology.isWritablePrimary,
      true,
      "MongoDB primary node is not available."
    );
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
});
