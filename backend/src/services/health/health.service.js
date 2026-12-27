import mongoose from "mongoose";

import {
  isCloudinaryConfigured,
  isSmtpConfigured,
} from "../../config/integrations.js";

const DEFAULT_PING_TIMEOUT_MS = 2000;

// Pings the active MongoDB connection without waiting for the driver's full
// server selection timeout, so readiness probes fail fast when the database is
// unavailable. Returns false instead of throwing so callers can keep the
// response shape consistent.
const pingDatabase = async ({
  timeoutMs = DEFAULT_PING_TIMEOUT_MS,
} = {}) => {
  if (
    mongoose.connection.readyState !== 1 ||
    !mongoose.connection.db
  ) {
    return false;
  }

  let timer;

  try {
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
      timer.unref?.();
    });

    const ping = mongoose.connection.db
      .admin()
      .command({ ping: 1, maxTimeMS: timeoutMs })
      .then(() => true)
      .catch(() => false);

    return await Promise.race([ping, timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

const getReadiness = async (options = {}) => {
  const databaseReady = await pingDatabase(options);

  return {
    ready: databaseReady,
    checks: {
      mongodb: { status: databaseReady ? "up" : "down" },
      smtp: { configured: isSmtpConfigured() },
      cloudinary: { configured: isCloudinaryConfigured() },
    },
  };
};

const healthService = {
  pingDatabase,
  getReadiness,
};

export default healthService;
