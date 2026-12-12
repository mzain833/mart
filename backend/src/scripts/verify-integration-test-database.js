
import "dotenv/config";
import mongoose from "mongoose";

const EXPECTED_DATABASE = "nexamart_integration_test";

const verifyIntegrationDatabase = async () => {
  const uri = process.env.INTEGRATION_TEST_MONGODB_URI;

  if (!uri) {
    throw new Error(
      "INTEGRATION_TEST_MONGODB_URI is not configured."
    );
  }

  let databaseName;

  try {
    databaseName = decodeURIComponent(
      new URL(uri).pathname.replace(/^\/+/, "")
    );
  } catch {
    throw new Error("Integration MongoDB URI is invalid.");
  }

  if (databaseName !== EXPECTED_DATABASE) {
    throw new Error(
      `Unsafe database target. Expected "${EXPECTED_DATABASE}", received "${databaseName || "empty"}".`
    );
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });

    const database = mongoose.connection.db;

    const ping = await database.admin().command({ ping: 1 });
    const topology = await database.admin().command({ hello: 1 });

    if (ping.ok !== 1) {
      throw new Error("MongoDB ping verification failed.");
    }

    console.log("Integration database connection verified.");
    console.log(`Database: ${database.databaseName}`);
    console.log(`Replica set: ${topology.setName || "Not detected"}`);
    console.log(
      `Primary available: ${Boolean(topology.isWritablePrimary)}`
    );
    console.log("No database documents were modified.");
  } finally {
    await mongoose.disconnect();
  }
};

verifyIntegrationDatabase().catch((error) => {
  console.error("Integration database verification failed:", error.message);
  process.exitCode = 1;
});
