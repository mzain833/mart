const PERCENT_FORMATTER = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 2,
});

const DATE_FORMATTER = new Intl.DateTimeFormat("en-PK", {
  dateStyle: "medium",
});

export const formatVendorCommission = (rate) => {
  const percent = Number(rate) * 100;

  return Number.isFinite(percent)
    ? `${PERCENT_FORMATTER.format(percent)}%`
    : "—";
};

export const formatVendorDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : DATE_FORMATTER.format(date);
};

export const rateToPercentInput = (rate) => {
  const percent = Number(rate) * 100;

  return Number.isFinite(percent)
    ? String(Math.round(percent * 100) / 100)
    : "";
};

export const percentToRate = (percent) =>
  Math.round(Number(percent) * 100) / 10000;
