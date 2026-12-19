import { useState } from "react";
import { Star } from "lucide-react";

const STAR_VALUES = [1, 2, 3, 4, 5];

export function StarRating({
  value = 0,
  size = 15,
  className = "",
}) {
  const numericValue = Math.min(
    5,
    Math.max(0, Number(value) || 0)
  );
  const percentage = (numericValue / 5) * 100;

  return (
    <span
      className={`review-stars ${className}`}
      style={{ "--review-star-size": `${size}px` }}
      role="img"
      aria-label={`${numericValue.toFixed(1)} out of 5 stars`}
    >
      <span className="review-stars__base" aria-hidden="true">
        {STAR_VALUES.map((star) => (
          <Star key={star} size={size} />
        ))}
      </span>

      <span
        className="review-stars__fill"
        style={{ width: `${percentage}%` }}
        aria-hidden="true"
      >
        {STAR_VALUES.map((star) => (
          <Star
            key={star}
            size={size}
            fill="currentColor"
          />
        ))}
      </span>
    </span>
  );
}

export function StarInput({
  value = 0,
  onChange,
  disabled = false,
  size = 28,
}) {
  const [hovered, setHovered] = useState(0);
  const activeValue = hovered || value;

  return (
    <div
      className="review-star-input"
      role="radiogroup"
      aria-label="Your rating"
    >
      <div className="review-star-input__stars">
        {STAR_VALUES.map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            className={`review-star-input__button ${
              star <= activeValue ? "is-active" : ""
            }`}
            onClick={() => onChange?.(star)}
            onMouseEnter={() => setHovered(star)}
            onMouseLeave={() => setHovered(0)}
            onFocus={() => setHovered(star)}
            onBlur={() => setHovered(0)}
            disabled={disabled}
          >
            <Star
              size={size}
              fill={
                star <= activeValue ? "currentColor" : "none"
              }
            />
          </button>
        ))}
      </div>

      <span className="review-star-input__value">
        {value
          ? `${value}.0 out of 5`
          : "Select a rating"}
      </span>
    </div>
  );
}

export default StarRating;
