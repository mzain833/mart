import { useState } from "react";
import { RotateCcw, X } from "lucide-react";

import { formatOrderPrice } from "../utils/orderUtils";

const ReturnRequestDialog = ({
  open,
  item,
  onClose,
  onConfirm,
  loading = false,
  serverError = "",
  onClearError,
}) => {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = (event) => {
    event.preventDefault();

    const normalized = reason.trim();

    if (normalized.length < 5) {
      setError("Please enter at least 5 characters.");
      return;
    }

    onConfirm(normalized);
  };

  const handleClose = () => {
    if (loading) return;

    setReason("");
    setError("");
    onClose();
  };

  return (
    <div className="cancel-dialog-overlay">
      <section
        className="cancel-dialog return-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="return-dialog-title"
      >
        <button
          type="button"
          className="cancel-dialog-close"
          onClick={handleClose}
          aria-label="Close dialog"
          disabled={loading}
        >
          <X size={20} />
        </button>

        <h2 id="return-dialog-title">Request Return</h2>

        <p>
          Tell us why you would like to return this delivered item. Our
          team will review your request.
        </p>

        {item && (
          <div className="return-dialog-summary">
            <strong>{item.name || "Product"}</strong>

            <span>
              <RotateCcw size={14} />
              Refundable value: {formatOrderPrice(item.amount || 0)}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label
            className="return-dialog-label"
            htmlFor="return-dialog-reason"
          >
            Return reason
          </label>

          <textarea
            id="return-dialog-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setError("");
              onClearError?.();
            }}
            placeholder="Describe the issue with this item..."
            rows={4}
            maxLength={500}
            disabled={loading}
            autoFocus
          />

          {(error || serverError) && (
            <span className="cancel-dialog-error" role="alert">
              {error || serverError}
            </span>
          )}

          <div className="cancel-dialog-actions">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
            >
              Keep Item
            </button>

            <button type="submit" disabled={loading}>
              {loading ? "Submitting..." : "Submit Return Request"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

export default ReturnRequestDialog;
