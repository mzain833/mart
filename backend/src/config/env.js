
import "dotenv/config";

const REQUIRED_ENV = [
  "JWT_SECRET",
  "CSRF_SECRET",
  "MONGODB_URI",
  "CLIENT_URL",
];

const validateEnv = () => {
  const missing = REQUIRED_ENV.filter(
    (key) => !process.env[key]?.trim()
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }

  const { JWT_SECRET, CSRF_SECRET, CLIENT_URL } = process.env;

  if (Buffer.byteLength(JWT_SECRET, "utf8") < 64) {
    throw new Error("JWT_SECRET must contain at least 64 bytes.");
  }

  if (Buffer.byteLength(CSRF_SECRET, "utf8") < 64) {
    throw new Error("CSRF_SECRET must contain at least 64 bytes.");
  }

  if (JWT_SECRET === CSRF_SECRET) {
    throw new Error("JWT_SECRET and CSRF_SECRET must be different.");
  }

  let clientUrl;

  try {
    clientUrl = new URL(CLIENT_URL);
  } catch {
    throw new Error("CLIENT_URL must be a valid URL.");
  }

  if (
    process.env.NODE_ENV === "production" &&
    clientUrl.protocol !== "https:"
  ) {
    throw new Error("CLIENT_URL must use HTTPS in production.");
  }

  const port = Number(process.env.PORT || 5000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid port between 1 and 65535.");
  }
};

validateEnv();

export default validateEnv;
