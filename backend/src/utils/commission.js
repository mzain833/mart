// Commission resolution helpers.
//
// Precedence (PRD MVP-06 / SRS FR-6 / OI-4):
//   1. vendor override rate when explicitly set
//   2. category rate when set
//   3. platform default rate
//
// A rate is a fraction between 0 and 1. Zero is a valid explicit override
// (for example the zero-commission legacy vendor); only null/undefined means
// "unset, inherit from the next level".
const COMMISSION_SOURCES = Object.freeze({
  VENDOR: "vendor",
  CATEGORY: "category",
  PLATFORM_DEFAULT: "platform_default",
});

const COMMISSION_SOURCE_VALUES = Object.freeze(
  Object.values(COMMISSION_SOURCES)
);

const isValidCommissionRate = (value) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 1;

/**
 * Converts a stored rate (number, Decimal128 or numeric string) to a plain
 * number, or null when it is unset. Unlike decimalToNumber, null is preserved
 * because an unset vendor/category rate must fall through to the next level.
 */
const normalizeCommissionRate = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;

  const parsed =
    typeof value === "number" ? value : Number(value.toString());

  if (!Number.isFinite(parsed)) {
    throw new Error("Commission rate must be a finite number.");
  }

  if (parsed < 0 || parsed > 1) {
    throw new Error("Commission rate must be between 0 and 1.");
  }

  return parsed;
};

/**
 * Resolves the effective commission rate and records which level supplied it.
 * Every supplied rate must be valid (null means unset).
 */
const resolveCommissionRate = ({
  vendorRate = null,
  categoryRate = null,
  platformDefaultRate,
}) => {
  const normalizedVendorRate = normalizeCommissionRate(vendorRate);

  if (normalizedVendorRate !== null) {
    return {
      rate: normalizedVendorRate,
      source: COMMISSION_SOURCES.VENDOR,
    };
  }

  const normalizedCategoryRate = normalizeCommissionRate(categoryRate);

  if (normalizedCategoryRate !== null) {
    return {
      rate: normalizedCategoryRate,
      source: COMMISSION_SOURCES.CATEGORY,
    };
  }

  const normalizedDefaultRate = normalizeCommissionRate(
    platformDefaultRate
  );

  if (normalizedDefaultRate === null) {
    throw new Error(
      "A platform default commission rate is required when no vendor or category rate is set."
    );
  }

  return {
    rate: normalizedDefaultRate,
    source: COMMISSION_SOURCES.PLATFORM_DEFAULT,
  };
};

export {
  COMMISSION_SOURCES,
  COMMISSION_SOURCE_VALUES,
  isValidCommissionRate,
  normalizeCommissionRate,
  resolveCommissionRate,
};
