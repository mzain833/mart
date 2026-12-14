import LoginRateLimit from "../../models/security/LoginRateLimit.model.js";

const DUPLICATE_KEY_ERROR_CODE = 11000;
const MAX_CREATE_ATTEMPTS = 3;

/**
 * express-rate-limit store backed by MongoDB.
 *
 * The default MemoryStore only protects a single process, so a second API
 * instance would allow a second set of attempts. Storing buckets in MongoDB
 * gives every instance the same counters without adding a Redis dependency.
 * The interface follows express-rate-limit v8 (init/increment/decrement/
 * resetKey/resetAll).
 */
class MongoRateLimitStore {
  constructor() {
    this.windowMs = 60 * 1000;
    // Buckets are shared through the database, not local to this process.
    this.localKeys = false;
  }

  init(options = {}) {
    const windowMs = Number(options.windowMs);

    if (Number.isFinite(windowMs) && windowMs > 0) {
      this.windowMs = windowMs;
    }
  }

  async increment(key) {
    const windowMs = this.windowMs;

    for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt += 1) {
      const now = new Date();
      const nextResetTime = new Date(now.getTime() + windowMs);

      try {
        // A single aggregation-pipeline update keeps the read/reset/increment
        // atomic: an expired bucket restarts at one hit, an active one adds.
        const bucket = await LoginRateLimit.findOneAndUpdate(
          { key },
          [
            {
              $set: {
                key,
                totalHits: {
                  $cond: [
                    { $gt: ["$resetTime", now] },
                    { $add: [{ $ifNull: ["$totalHits", 0] }, 1] },
                    1,
                  ],
                },
                resetTime: {
                  $cond: [
                    { $gt: ["$resetTime", now] },
                    "$resetTime",
                    nextResetTime,
                  ],
                },
              },
            },
          ],
          {
            upsert: true,
            returnDocument: "after",
            updatePipeline: true,
          }
        ).lean();

        return {
          totalHits: bucket.totalHits,
          resetTime: bucket.resetTime,
        };
      } catch (error) {
        // Two first requests can race to create the bucket. One wins the
        // unique index; retry reads the winner and increments it.
        if (error?.code !== DUPLICATE_KEY_ERROR_CODE) {
          throw error;
        }
      }
    }

    throw new Error("Unable to increment the login rate-limit bucket.");
  }

  async decrement(key) {
    await LoginRateLimit.updateOne(
      { key, totalHits: { $gt: 0 } },
      { $inc: { totalHits: -1 } }
    );
  }

  async resetKey(key) {
    await LoginRateLimit.deleteOne({ key });
  }

  async resetAll() {
    await LoginRateLimit.deleteMany({});
  }
}

export default MongoRateLimitStore;
