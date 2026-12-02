
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const MAX_DEPTH = 20;

const BLOCKED_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

const containsUnsafeMongoKeys = (value, depth = 0) => {
  if (depth > MAX_DEPTH) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.some((item) =>
      containsUnsafeMongoKeys(item, depth + 1)
    );
  }

  if (value === null || typeof value !== "object") {
    return false;
  }

  return Object.entries(value).some(([key, nestedValue]) => {
    if (
      key.startsWith("$") ||
      key.includes(".") ||
      BLOCKED_KEYS.has(key)
    ) {
      return true;
    }

    return containsUnsafeMongoKeys(nestedValue, depth + 1);
  });
};

const noSqlInjectionProtection = (req, res, next) => {
  try {
    if (
      containsUnsafeMongoKeys(req.body) ||
      containsUnsafeMongoKeys(req.query)
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Request contains invalid or unsupported data."
      );
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

export default noSqlInjectionProtection;
