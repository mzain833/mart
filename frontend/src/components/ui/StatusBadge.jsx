import "./status-badge.css";

const STATUS_CONFIG = {
  // Pending / in-flight
  pending: { tone: "pending", label: "Pending" },
  placed: { tone: "pending", label: "Order Placed" },
  processing: { tone: "pending", label: "Processing" },
  unpaid: { tone: "pending", label: "Unpaid" },
  low_stock: { tone: "pending", label: "Low Stock" },

  // Success
  approved: { tone: "success", label: "Approved" },
  delivered: { tone: "success", label: "Delivered" },
  active: { tone: "success", label: "Active" },
  available: { tone: "success", label: "Available" },
  paid: { tone: "success", label: "Paid" },
  sale: { tone: "success", label: "Sale" },
  published: { tone: "success", label: "Published" },

  // Informational
  confirmed: { tone: "info", label: "Confirmed" },
  shipped: { tone: "info", label: "Shipped" },
  partially_delivered: {
    tone: "info",
    half: true,
    label: "Partially Delivered",
  },
  partially_refunded: {
    tone: "info",
    half: true,
    label: "Partially Refunded",
  },

  // Danger
  rejected: { tone: "danger", label: "Rejected" },
  cancelled: { tone: "danger", label: "Cancelled" },
  failed: { tone: "danger", label: "Failed" },
  out_of_stock: { tone: "danger", label: "Out of Stock" },
  reversal: { tone: "danger", label: "Reversal" },

  // Neutral
  suspended: { tone: "neutral", label: "Suspended" },
  inactive: { tone: "neutral", label: "Inactive" },
  hidden: { tone: "neutral", label: "Hidden" },
  draft: { tone: "neutral", label: "Draft" },
  refunded: { tone: "neutral", label: "Refunded" },
};

const humanize = (value = "") =>
  String(value)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());

export function StatusBadge({
  status,
  label,
  size = "md",
  className = "",
}) {
  const key = String(status || "").toLowerCase();
  const config = STATUS_CONFIG[key] || { tone: "neutral", label: humanize(key) };

  return (
    <span
      className={`nx-status-badge nx-status-badge--${config.tone} nx-status-badge--${size} ${className}`}
    >
      <span
        className={`nx-status-badge__dot ${
          config.half ? "nx-status-badge__dot--half" : ""
        }`}
        aria-hidden="true"
      />
      {label ?? config.label ?? "Unknown"}
    </span>
  );
}

export default StatusBadge;
