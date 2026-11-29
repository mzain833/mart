const PRICE_FORMATTER = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 2,
});

export function formatCurrency(value) {
  if (value === null || value === undefined || value === "") {
    return "Price unavailable";
  }

  const normalizedValue =
    typeof value === "number"
      ? value
      : Number(String(value).replace(/[^\d.-]/g, ""));

  if (!Number.isFinite(normalizedValue) || normalizedValue < 0) {
    return "Price unavailable";
  }

  return `Rs ${PRICE_FORMATTER.format(normalizedValue)}`;
}