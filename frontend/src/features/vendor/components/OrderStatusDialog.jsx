import { useEffect, useId, useRef, useState } from "react";

import { ConfirmDialog } from "../../../components/ui";
import { ORDER_ITEM_TRANSITIONS } from "../utils/orderTransitions";

import "./order-status-dialog.css";

const STATUS_LABELS = Object.freeze({
  placed: "Placed",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
});

const labelFor = (status) => STATUS_LABELS[status] ?? status;

/**
 * Dialog to move a single order item to its next fulfilment stage.
 * Only the transitions allowed by the backend are offered. A cancellation
 * requires a reason of 5 to 500 characters.
 */
export default function OrderStatusDialog({
  isOpen,
  item,
  isSubmitting = false,
  onConfirm,
  onClose,
}) {
  const reasonId = useId();
  const firstOptionRef = useRef(null);
  const reasonRef = useRef(null);
  const [nextStatus, setNextStatus] = useState("");
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState("");

  const currentStatus = item?.currentStatus || "placed";
  const validNext = ORDER_ITEM_TRANSITIONS[currentStatus] ?? [];
  const requiresReason = nextStatus === "cancelled";
  const isOpenWithItem = Boolean(isOpen && item && validNext.length > 0);

  // Land focus on the first status choice once the dialog is mounted.
  useEffect(() => {
    if (isOpenWithItem) {
      firstOptionRef.current?.focus();
    }
  }, [isOpenWithItem]);

  // Move focus to the reason box as soon as cancellation is chosen.
  useEffect(() => {
    if (requiresReason) {
      reasonRef.current?.focus();
    }
  }, [requiresReason]);

  // The parent remounts this dialog for each item (via `key`), so the form
  // always starts fresh without a reset effect.
  if (!isOpenWithItem) {
    return null;
  }

  const handleConfirm = () => {
    if (isSubmitting) return;

    if (!nextStatus) {
      setFieldError("Choose the status you want to move this item to.");
      return;
    }

    const trimmedReason = reason.trim();

    if (requiresReason && trimmedReason.length < 5) {
      setFieldError("Add a cancellation reason of at least 5 characters.");
      return;
    }

    if (requiresReason && trimmedReason.length > 500) {
      setFieldError("The cancellation reason cannot exceed 500 characters.");
      return;
    }

    setFieldError("");

    onConfirm?.({
      nextStatus,
      reason: trimmedReason,
    });
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title="Update item status"
      description={`This item is currently ${labelFor(
        currentStatus
      ).toLowerCase()}. Choose the next stage for this order item.`}
      confirmLabel={requiresReason ? "Cancel item" : "Update status"}
      cancelLabel="Keep as is"
      tone={requiresReason ? "danger" : "default"}
      isSubmitting={isSubmitting}
      onConfirm={handleConfirm}
      onClose={onClose}
    >
      <div className="order-status-dialog__body">
        <fieldset className="order-status-dialog__options">
          <legend className="order-status-dialog__label">New status</legend>

          <div className="order-status-dialog__grid">
            {validNext.map((status, index) => {
              const optionId = `${reasonId}-${status}`;
              const selected = nextStatus === status;

              return (
                <label
                  key={status}
                  htmlFor={optionId}
                  className={`order-status-dialog__option ${
                    selected ? "is-active" : ""
                  } ${status === "cancelled" ? "is-danger" : ""}`}
                >
                  <input
                    ref={index === 0 ? firstOptionRef : undefined}
                    id={optionId}
                    type="radio"
                    name={`${reasonId}-status`}
                    value={status}
                    checked={selected}
                    disabled={isSubmitting}
                    onChange={() => {
                      setNextStatus(status);
                      setFieldError("");
                    }}
                  />
                  <span
                    className="order-status-dialog__option-dot"
                    aria-hidden="true"
                  />
                  <span className="order-status-dialog__option-label">
                    {labelFor(status)}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {requiresReason && (
          <div className="order-status-dialog__reason">
            <label
              className="order-status-dialog__label"
              htmlFor={reasonId}
            >
              Cancellation reason
            </label>

            <textarea
              ref={reasonRef}
              id={reasonId}
              className={`order-status-dialog__reason-input ${
                fieldError ? "is-invalid" : ""
              }`}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setFieldError("");
              }}
              placeholder="Why is this item being cancelled? (5 to 500 characters)"
              maxLength={500}
              rows={3}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={`${reasonId}-help`}
            />

            <p
              className="order-status-dialog__reason-help"
              id={`${reasonId}-help`}
            >
              The customer sees this note. Between 5 and 500 characters.
            </p>
          </div>
        )}

        {fieldError && (
          <p className="order-status-dialog__error" role="alert">
            {fieldError}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}
