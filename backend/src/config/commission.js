// Platform-wide default commission rate used when neither the vendor nor the
// product category defines an override. Stored/read as a fraction from 0 to 1.
const DEFAULT_PLATFORM_COMMISSION_RATE = 0.1;

const parsePlatformDefaultCommissionRate = (rawValue) => {
  if (rawValue === undefined || rawValue === null) {
    return DEFAULT_PLATFORM_COMMISSION_RATE;
  }

  const normalized = String(rawValue).trim();

  if (normalized === "") {
    return DEFAULT_PLATFORM_COMMISSION_RATE;
  }

  const parsed = Number(normalized);

  if (
    !Number.isFinite(parsed) ||
    parsed < 0 ||
    parsed > 1
  ) {
    throw new Error(
      "PLATFORM_DEFAULT_COMMISSION_RATE must be a number between 0 and 1."
    );
  }

  return parsed;
};

const getPlatformDefaultCommissionRate = (rawValue) =>
  parsePlatformDefaultCommissionRate(
    rawValue === undefined
      ? process.env.PLATFORM_DEFAULT_COMMISSION_RATE
      : rawValue
  );

export {
  DEFAULT_PLATFORM_COMMISSION_RATE,
  getPlatformDefaultCommissionRate,
  parsePlatformDefaultCommissionRate,
};
