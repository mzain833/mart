import "./skeleton.css";

/**
 * Layout-matched shimmer placeholder.
 * Variants: text, title, avatar, circle, rect, stat.
 */
export function Skeleton({
  variant = "text",
  width,
  height,
  lines = 1,
  className = "",
}) {
  const style = {
    ...(width ? { width } : null),
    ...(height ? { height } : null),
  };

  if (lines > 1) {
    return (
      <div className={`nx-skeleton-stack ${className}`} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => (
          <span
            key={index}
            className="nx-skeleton nx-skeleton--text"
            style={{
              ...style,
              width: index === lines - 1 ? "68%" : width || "100%",
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <span
      className={`nx-skeleton nx-skeleton--${variant} ${className}`}
      style={style}
      aria-hidden="true"
    />
  );
}

export default Skeleton;
