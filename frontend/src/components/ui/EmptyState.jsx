import { Package } from "lucide-react";

import "./empty-state.css";

export function EmptyState({
  icon: Icon = Package,
  title,
  description,
  action,
  className = "",
}) {
  return (
    <div
      className={`nx-empty-state ${className}`}
      role="region"
      aria-label={title || "No items found"}
    >
      <span className="nx-empty-state__icon" aria-hidden="true">
        <Icon size={26} />
      </span>

      {title && <h2 className="nx-empty-state__title">{title}</h2>}
      {description && (
        <p className="nx-empty-state__description">{description}</p>
      )}

      {action && <div className="nx-empty-state__action">{action}</div>}
    </div>
  );
}

export default EmptyState;
