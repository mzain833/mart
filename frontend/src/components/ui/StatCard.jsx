import useCountUp from "../../hooks/useCountUp";
import { formatCurrency } from "../../lib/formatCurrency";

import "./stat-card.css";

const formatNumber = (value) =>
  new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(value);

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  format = "number",
  loading = false,
  index = 0,
}) {
  const isNumeric = Number.isFinite(Number(value));
  const animatedValue = useCountUp(value, { enabled: !loading && isNumeric });

  const formatValue = (nextValue) => {
    if (!Number.isFinite(Number(nextValue))) {
      return nextValue ?? "—";
    }

    if (typeof format === "function") {
      return format(Number(nextValue));
    }

    if (format === "currency") {
      return formatCurrency(Number(nextValue));
    }

    if (format === "percent") {
      return `${formatNumber(Number(nextValue))}%`;
    }

    return formatNumber(Number(nextValue));
  };

  const displayValue = isNumeric && !loading ? animatedValue : value;
  const revealStyle = loading ? undefined : { "--i": index };

  return (
    <article
      className={`nx-stat-card ${loading ? "is-loading" : "nx-reveal"}`}
      style={revealStyle}
      aria-label={label}
    >
      <div className="nx-stat-card__top">
        <span className="nx-stat-card__label">{label}</span>
        {Icon && (
          <span className="nx-stat-card__icon" aria-hidden="true">
            <Icon size={18} />
          </span>
        )}
      </div>

      {loading ? (
        <div className="nx-stat-card__skeleton" aria-hidden="true">
          <span className="nx-skeleton nx-stat-card__skeleton-value" />
          <span className="nx-skeleton nx-stat-card__skeleton-hint" />
        </div>
      ) : (
        <>
          <strong className="nx-stat-card__value">
            {formatValue(displayValue)}
          </strong>
          {hint && <span className="nx-stat-card__hint">{hint}</span>}
        </>
      )}
    </article>
  );
}

export default StatCard;
