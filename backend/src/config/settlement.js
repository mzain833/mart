// Settlement rules for vendor earnings.
//
// Delivered items accrue vendor earnings immediately, but the net amount only
// becomes payable after the return window. The window is derived from the
// configured number of days so no background job is required: availability is
// read from `availableAt` at balance time.
const DEFAULT_RETURN_WINDOW_DAYS = 7;
const MAX_RETURN_WINDOW_DAYS = 365;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

const parseReturnWindowDays = (rawValue) => {
  if (rawValue === undefined || rawValue === null) {
    return DEFAULT_RETURN_WINDOW_DAYS;
  }

  const normalized = String(rawValue).trim();

  if (normalized === "") {
    return DEFAULT_RETURN_WINDOW_DAYS;
  }

  const parsed = Number(normalized);

  if (
    !Number.isInteger(parsed) ||
    parsed < 0 ||
    parsed > MAX_RETURN_WINDOW_DAYS
  ) {
    throw new Error(
      `VENDOR_RETURN_WINDOW_DAYS must be a whole number between 0 and ${MAX_RETURN_WINDOW_DAYS}.`
    );
  }

  return parsed;
};

const returnWindowDays = parseReturnWindowDays(
  process.env.VENDOR_RETURN_WINDOW_DAYS
);

const getAvailableAt = (deliveredAt = new Date()) =>
  new Date(
    new Date(deliveredAt).getTime() +
      returnWindowDays * DAY_IN_MS
  );

const settlement = Object.freeze({
  returnWindowDays,
  currency: "PKR",
});

export {
  DEFAULT_RETURN_WINDOW_DAYS,
  MAX_RETURN_WINDOW_DAYS,
  getAvailableAt,
  parseReturnWindowDays,
};
export default settlement;
