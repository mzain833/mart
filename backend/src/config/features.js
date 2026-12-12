const parseBooleanFlag = (value, fallback = false) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }

  const normalizedValue = String(value).trim().toLowerCase();

  if (["1", "true", "yes", "on"].includes(normalizedValue)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalizedValue)) {
    return false;
  }

  return fallback;
};

const features = Object.freeze({
  // When enabled, public catalog reads require an approved product that
  // belongs to an approved vendor. Disabled by default so the storefront
  // keeps its current behaviour until the legacy migration is complete.
  vendorPublicVisibility: parseBooleanFlag(
    process.env.FEATURE_VENDOR_PUBLIC_VISIBILITY,
    false
  ),

  // Admin-created products are assigned to the legacy vendor so the existing
  // catalog stays purchasable after the order-item migration. This is a no-op
  // until the legacy vendor exists in the database.
  vendorDefaultAssignment: parseBooleanFlag(
    process.env.FEATURE_VENDOR_DEFAULT_ASSIGNMENT,
    true
  ),

  // Reserved for Stage 2: exposes the vendor self-service API namespace.
  vendorSelfService: parseBooleanFlag(
    process.env.FEATURE_VENDOR_SELF_SERVICE,
    false
  ),
});

export { parseBooleanFlag };
export default features;
