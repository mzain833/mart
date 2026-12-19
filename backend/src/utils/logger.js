// Dependency-free structured logger.
//
// Every log line is a single JSON object on stdout/stderr so log collectors can
// parse it without a custom format. Sensitive values are redacted before
// serialization. Request-scoped logs must pass the request id explicitly.
const LEVELS = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
});

const MIN_LEVEL =
  LEVELS[process.env.LOG_LEVEL?.trim().toLowerCase()] ?? LEVELS.info;

const REDACTED = "[redacted]";

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordhash",
  "currentpassword",
  "newpassword",
  "confirmpassword",
  "token",
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "cookie",
  "setcookie",
  "authorization",
  "csrftoken",
  "secret",
  "jwtsecret",
  "csrfsecret",
  "smtpapppassword",
  "guestaccesstoken",
  "guestaccesstokenencrypted",
  "emailverificationtokenhash",
  "verificationtoken",
  "passwordresettoken",
  "passwordresettokenhash",
  "passwordresetexpiresat",
  "resettoken",
  "reseturl",
  "payoutaccount",
  "accountnumber",
  "iban",
]);

const redact = (value, depth = 0) => {
  if (value === null || value === undefined) return value;

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "object") {
    if (depth >= 4) return "[depth-limit]";

    if (Array.isArray(value)) {
      return value
        .slice(0, 50)
        .map((entry) => redact(entry, depth + 1));
    }

    const output = {};

    for (const [key, nestedValue] of Object.entries(value)) {
      output[key] = SENSITIVE_KEYS.has(key.toLowerCase())
        ? REDACTED
        : redact(nestedValue, depth + 1);
    }

    return output;
  }

  return value;
};

const write = (level, message, context = {}) => {
  if (LEVELS[level] < MIN_LEVEL) return;

  const record = {
    time: new Date().toISOString(),
    level,
    message: String(message),
    ...redact(context),
  };

  const line = `${JSON.stringify(record)}\n`;

  if (level === "error") {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
};

const logger = {
  debug: (message, context) => write("debug", message, context),
  info: (message, context) => write("info", message, context),
  warn: (message, context) => write("warn", message, context),
  error: (message, context) => write("error", message, context),
};

export { logger, redact };
export default logger;
