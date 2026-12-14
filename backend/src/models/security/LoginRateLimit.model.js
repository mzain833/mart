import mongoose from "mongoose";

// Shared rate-limit buckets for the login endpoint. Buckets live in MongoDB so
// the limit holds across every API instance instead of being per-process.
// Documents expire automatically one window after their last reset time.
const loginRateLimitSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      maxlength: 320,
    },
    totalHits: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    resetTime: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
    strict: "throw",
  }
);

loginRateLimitSchema.index(
  { key: 1 },
  { unique: true, name: "unique_login_rate_limit_key" }
);

// MongoDB removes expired buckets in the background; the limiter itself also
// treats a bucket with a past resetTime as expired.
loginRateLimitSchema.index(
  { resetTime: 1 },
  { expireAfterSeconds: 0, name: "login_rate_limit_ttl" }
);

const LoginRateLimit = mongoose.model(
  "LoginRateLimit",
  loginRateLimitSchema
);

export default LoginRateLimit;
