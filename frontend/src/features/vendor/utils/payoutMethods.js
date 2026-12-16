export const VENDOR_PAYOUT_METHODS = Object.freeze([
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "easypaisa", label: "Easypaisa" },
  { value: "jazzcash", label: "JazzCash" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
]);

export const getPayoutMethodLabel = (method) => {
  if (!method) return "—";

  const match = VENDOR_PAYOUT_METHODS.find((option) => option.value === method);

  if (match) return match.label;

  return String(method)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
};
