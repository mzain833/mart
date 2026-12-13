import ApiError from "./ApiError.js";
import { HTTP_STATUS } from "../constants/index.js";

/**
 * Parses an ISO date or `YYYY-MM-DD` query value. Plain dates expand to the
 * full UTC day so `to` includes the entire selected date.
 */
const parseDateFilter = (value, field, endOfDay = false) => {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be a valid date.`
    );
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be a valid date.`
    );
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date.setUTCHours(
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0
    );
  }

  return date;
};

const parseOptionalDateRange = ({ from, to } = {}) => {
  const parsedFrom =
    from === undefined
      ? null
      : parseDateFilter(from, "From date");

  const parsedTo =
    to === undefined
      ? null
      : parseDateFilter(to, "To date", true);

  if (parsedFrom && parsedTo && parsedFrom > parsedTo) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "From date cannot be later than to date."
    );
  }

  return { from: parsedFrom, to: parsedTo };
};

export { parseDateFilter, parseOptionalDateRange };
