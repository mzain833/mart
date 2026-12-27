import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

import authRoutes from "./routes/auth/auth.routes.js";
import orderRoutes from "./routes/order/order.routes.js";
import productRoutes from "./routes/product/product.routes.js";
import adminRoutes from "./routes/admin/admin.routes.js";
import categoryRoutes from "./routes/category/category.routes.js";
import adminCategoryRoutes from "./routes/category/category.admin.routes.js";
import shippingRoutes from "./routes/shipping/shipping.routes.js";
import customerShippingRoutes from "./routes/shipping/customer-shipping.routes.js";
import vendorRoutes from "./routes/vendor/vendor.routes.js";
import vendorSelfRoutes from "./routes/vendor/vendor-self.routes.js";
import adminVendorRoutes from "./routes/vendor/admin-vendor.routes.js";
import reviewRoutes from "./routes/review/review.routes.js";
import healthRoutes from "./routes/health/health.routes.js";
import noSqlInjectionProtection from "./middleware/security/no-sql-injection.middleware.js";
import MongoRateLimitStore from "./middleware/security/mongo-rate-limit.store.js";
import requestContext from "./middleware/request-context.middleware.js";

import {
  initializeCsrfSession,
  generateCsrfToken,
  csrfProtection,
} from "./config/csrf.js";

import notFoundMiddleware from "./middleware/not-found.middleware.js";
import errorMiddleware from "./middleware/error.middleware.js";

const app = express();

const isProduction = process.env.NODE_ENV === "production";

// Trust one reverse proxy in production; never trust arbitrary proxies.
app.set("trust proxy", isProduction ? 1 : false);

// Security headers
app.use(helmet());

// CORS
app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-CSRF-Token",
      "Idempotency-Key",
    ],
  })
);

// Request parsing
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());
app.use(requestContext);
app.use(noSqlInjectionProtection);

// Health probes are mounted before the API rate limiter so load balancers and
// orchestrators can poll liveness/readiness frequently without exhausting the
// shared API quota. They do not require CSRF or authentication.
app.use("/api/v1/health", healthRoutes);

// Authentication responses can contain session or recovery data. Never let
// browsers or shared proxies cache them.
app.use("/api/v1/auth", (req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// Global API rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

app.use("/api", apiLimiter);

// CSRF session initialization
app.use("/api/v1", initializeCsrfSession);

// CSRF bootstrap
app.get("/api/v1/auth/csrf-token", (req, res) => {
  const csrfToken = generateCsrfToken(req, res);

  return res.status(200).json({
    success: true,
    data: { csrfToken },
  });
});

// CSRF protection
app.use("/api/v1", csrfProtection);

// Strict login rate limiting (NFR-1).
//
// Five failed attempts per minute are allowed for one IP + identity pair, and
// a wider per-IP cap stops an attacker from rotating identities to bypass it.
// Buckets are stored in MongoDB so the limit is shared by every instance.
const LOGIN_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const LOGIN_IDENTITY_ATTEMPT_LIMIT = 5;
const LOGIN_IP_ATTEMPT_LIMIT = 20;

const getLoginClientKey = (req) => ipKeyGenerator(req.ip || "");

const getLoginIdentityKey = (req) => {
  const email = req.body?.email;

  return typeof email === "string" ? email.trim().toLowerCase() : "";
};

const loginIdentityLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: LOGIN_IDENTITY_ATTEMPT_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) =>
    `login:identity:${getLoginClientKey(req)}:${
      getLoginIdentityKey(req) || "anonymous"
    }`,
  message: {
    success: false,
    message:
      "Too many failed login attempts. Please try again after a minute.",
  },
});

const loginIpLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: LOGIN_IP_ATTEMPT_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) => `login:ip:${getLoginClientKey(req)}`,
  message: {
    success: false,
    message:
      "Too many login attempts from this network. Please try again after a minute.",
  },
});

// Apply only to login endpoint: per-IP cap first, then the stricter identity
// limit so the sixth attempt for one account is rejected.
app.post(
  "/api/v1/auth/login",
  loginIpLimiter,
  loginIdentityLimiter
);

// Password reset requests are rate limited per IP and per email+IP pair so
// the endpoint cannot be used to flood inboxes or enumerate accounts.
const PASSWORD_RESET_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_RESET_IDENTITY_LIMIT = 3;
const PASSWORD_RESET_IP_LIMIT = 20;
const PASSWORD_RESET_RATE_LIMIT_MESSAGE =
  "Too many password reset requests. Please try again later.";

const getPasswordResetIdentityKey = (req) => {
  const email = req.body?.email;

  return typeof email === "string"
    ? email.trim().toLowerCase()
    : "";
};

const passwordResetIpLimiter = rateLimit({
  windowMs: PASSWORD_RESET_RATE_LIMIT_WINDOW_MS,
  limit: PASSWORD_RESET_IP_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) =>
    `forgot-password:ip:${getLoginClientKey(req)}`,
  message: {
    success: false,
    message: PASSWORD_RESET_RATE_LIMIT_MESSAGE,
  },
});

const passwordResetIdentityLimiter = rateLimit({
  windowMs: PASSWORD_RESET_RATE_LIMIT_WINDOW_MS,
  limit: PASSWORD_RESET_IDENTITY_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) =>
    `forgot-password:identity:${getLoginClientKey(req)}:${
      getPasswordResetIdentityKey(req) || "anonymous"
    }`,
  message: {
    success: false,
    message: PASSWORD_RESET_RATE_LIMIT_MESSAGE,
  },
});

app.post(
  "/api/v1/auth/forgot-password",
  passwordResetIpLimiter,
  passwordResetIdentityLimiter
);

// Reset submissions perform password hashing and token state changes, so
// throttle them per IP to prevent brute force and CPU exhaustion.
const RESET_PASSWORD_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RESET_PASSWORD_IP_LIMIT = 20;
const RESET_PASSWORD_RATE_LIMIT_MESSAGE =
  "Too many password reset attempts. Please try again later.";

const resetPasswordIpLimiter = rateLimit({
  windowMs: RESET_PASSWORD_RATE_LIMIT_WINDOW_MS,
  limit: RESET_PASSWORD_IP_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) =>
    `reset-password:ip:${getLoginClientKey(req)}`,
  message: {
    success: false,
    message: RESET_PASSWORD_RATE_LIMIT_MESSAGE,
  },
});

app.post(
  "/api/v1/auth/reset-password",
  resetPasswordIpLimiter
);

// Return requests create records that admins review. Throttle submissions per
// IP to stop request spam and order-owner enumeration attempts.
const RETURN_REQUEST_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RETURN_REQUEST_IP_LIMIT = 20;
const RETURN_REQUEST_RATE_LIMIT_MESSAGE =
  "Too many return requests. Please try again later.";

const returnRequestIpLimiter = rateLimit({
  windowMs: RETURN_REQUEST_RATE_LIMIT_WINDOW_MS,
  limit: RETURN_REQUEST_IP_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) =>
    `return-request:ip:${getLoginClientKey(req)}`,
  message: {
    success: false,
    message: RETURN_REQUEST_RATE_LIMIT_MESSAGE,
  },
});

app.post(
  "/api/v1/orders/my-orders/:orderId/items/:itemId/return",
  returnRequestIpLimiter
);

// Product review submissions are limited per IP to stop review spam.
const REVIEW_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const REVIEW_IP_LIMIT = 10;
const REVIEW_RATE_LIMIT_MESSAGE =
  "Too many review submissions. Please try again later.";

const reviewIpLimiter = rateLimit({
  windowMs: REVIEW_RATE_LIMIT_WINDOW_MS,
  limit: REVIEW_IP_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new MongoRateLimitStore(),
  keyGenerator: (req) =>
    `review:ip:${getLoginClientKey(req)}`,
  message: {
    success: false,
    message: REVIEW_RATE_LIMIT_MESSAGE,
  },
});

app.post(
  "/api/v1/products/:slug/reviews",
  reviewIpLimiter
);

// API routes
app.use("/api/v1/products", productRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/admin/vendors", adminVendorRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/categories", categoryRoutes);
app.use("/api/v1/admin/categories", adminCategoryRoutes);
app.use("/api/v1/admin/shipping-zones", shippingRoutes);
app.use("/api/v1/shipping", customerShippingRoutes);

// Vendor routes
app.use("/api/v1/vendors", vendorRoutes);
app.use("/api/v1/vendor-applications", vendorRoutes);
app.use("/api/v1/vendor", vendorSelfRoutes);

// Error handling
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;