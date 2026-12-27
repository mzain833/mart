// Shared integration configuration helpers.
//
// SMTP and Cloudinary are optional in development but required in production.
// Keeping the key lists here avoids drift between startup env validation and
// the readiness endpoint that reports whether each integration is configured.

export const SMTP_CONNECTION_ENV = Object.freeze([
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_APP_PASSWORD",
]);

export const CLOUDINARY_ENV = Object.freeze([
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
]);

const readEnv = (key) => (process.env[key] ?? "").trim();

export const isSmtpConfigured = () =>
  SMTP_CONNECTION_ENV.every((key) => readEnv(key) !== "");

export const isCloudinaryConfigured = () =>
  CLOUDINARY_ENV.every((key) => readEnv(key) !== "");
