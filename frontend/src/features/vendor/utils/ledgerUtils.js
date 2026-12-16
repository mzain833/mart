import { formatCurrency } from "../../../lib/formatCurrency";
import { formatOrderDate } from "../../orders/utils/orderUtils";

export const LEDGER_TYPE_FILTERS = Object.freeze([
  { value: "all", label: "All types" },
  { value: "sale", label: "Sale" },
  { value: "reversal", label: "Reversal" },
]);

export const formatSignedCurrency = (value) => {
  const numeric = Number(value) || 0;

  return numeric < 0
    ? `-${formatCurrency(Math.abs(numeric))}`
    : formatCurrency(numeric);
};

export const formatLedgerDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : formatOrderDate(date);
};
