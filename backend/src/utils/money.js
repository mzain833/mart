// Shared money helpers. The project stores money as plain numbers and rounds
// every derived amount to two decimal places with the same half-up rule.
const roundMoney = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

// Mongoose Decimal128 values are not plain numbers. Commission snapshots are
// stored as Decimal128, so every read has to normalize them first.
const decimalToNumber = (value) => {
  if (value === null || value === undefined) return 0;

  const parsed =
    typeof value === "number" ? value : Number(value.toString());

  return Number.isFinite(parsed) ? parsed : 0;
};

const isFiniteMoney = (value) =>
  Number.isFinite(Number(value)) && Number(value) >= 0;

export { decimalToNumber, isFiniteMoney, roundMoney };
