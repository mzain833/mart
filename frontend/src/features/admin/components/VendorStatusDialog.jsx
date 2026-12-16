import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  Ban,
  XCircle,
} from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Modal, StatusBadge } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";

import "./vendor-action-dialogs.css";

const STATUS_CONFIG = Object.freeze({
  approve: {
    title: "Approve vendor",
    targetStatus: "approved",
    confirmLabel: "Approve vendor",
    tone: "primary",
    icon: CheckCircle2,
    description:
      "Approving gives the owner vendor access and lets the storefront go live on NexaMart.",
    successMessage: "Vendor approved.",
  },
  reject: {
    title: "Reject application",
    targetStatus: "rejected",
    confirmLabel: "Reject application",
    tone: "danger",
    icon: XCircle,
    description:
      "Rejecting returns the owner to a customer account. They can correct the application and re-apply later.",
    successMessage: "Application rejected.",
  },
  suspend: {
    title: "Suspend vendor",
    targetStatus: "suspended",
    confirmLabel: "Suspend vendor",
    tone: "danger",
    icon: Ban,
    description:
      "Suspending pauses the vendor workspace and storefront. Existing orders, ledger entries and balances are preserved.",
    successMessage: "Vendor suspended.",
  },
  reinstate: {
    title: "Reinstate vendor",
    targetStatus: "approved",
    confirmLabel: "Reinstate vendor",
    tone: "primary",
    icon: RotateCcw,
    description:
      "Reinstating restores the vendor's approved status and workspace access.",
    successMessage: "Vendor reinstated.",
  },
});

const REASON_MIN = 5;
const REASON_MAX = 1000;

export default function VendorStatusDialog({
  isOpen,
  mode = "approve",
  vendor,
  onClose,
  onUpdated,
}) {
  const reasonId = useId();
  const config = STATUS_CONFIG[mode] ?? STATUS_CONFIG.approve;
  const Icon = config.icon ?? ShieldAlert;

  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleClose = () => {
    if (isSubmitting) return;
    onClose?.();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const trimmed = reason.trim();

    if (trimmed.length < REASON_MIN) {
      setFieldError(
        `Add a reason of at least ${REASON_MIN} characters so this change is documented.`
      );
      return;
    }

    if (trimmed.length > REASON_MAX) {
      setFieldError(`The reason cannot exceed ${REASON_MAX} characters.`);
      return;
    }

    setFieldError("");
    setFormError("");
    setIsSubmitting(true);

    try {
      await vendorService.updateAdminVendorStatus(vendor._id, {
        status: config.targetStatus,
        reason: trimmed,
      });

      toast.success(config.successMessage);
      onUpdated?.();
      onClose?.();
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        "We couldn't update this vendor's status."
      );

      setFormError(message);
      toast.error(message);
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title={config.title}>
      <form className="vendor-dialog" onSubmit={handleSubmit} noValidate>
        <div className="vendor-dialog__intro-row">
          <span
            className={`vendor-dialog__intro-icon vendor-dialog__intro-icon--${config.tone}`}
            aria-hidden="true"
          >
            <Icon size={18} />
          </span>
          <p className="vendor-dialog__intro">{config.description}</p>
        </div>

        <div className="vendor-dialog__callout">
          <div className="vendor-dialog__status-flow">
            <div className="vendor-dialog__status-side">
              <span className="vendor-dialog__callout-label">Current</span>
              <StatusBadge status={vendor.status} />
            </div>

            <ArrowRight
              size={17}
              className="vendor-dialog__flow-arrow"
              aria-hidden="true"
            />

            <div className="vendor-dialog__status-side">
              <span className="vendor-dialog__callout-label">New status</span>
              <StatusBadge
                status={config.targetStatus}
                label={
                  config.targetStatus.charAt(0).toUpperCase() +
                  config.targetStatus.slice(1)
                }
              />
            </div>
          </div>
        </div>

        <div className="nx-field">
          <label className="nx-label" htmlFor={reasonId}>
            Reason <span className="vendor-dialog__required">Required</span>
          </label>

          <textarea
            id={reasonId}
            className="nx-textarea"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (fieldError) setFieldError("");
              if (formError) setFormError("");
            }}
            placeholder="Explain why this status change is being made…"
            maxLength={REASON_MAX}
            rows={4}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={`${reasonId}-help`}
            required
          />

          <div className="vendor-dialog__meta" id={`${reasonId}-help`}>
            <span>Recorded in the vendor history and audit trail.</span>
            <span className="vendor-dialog__counter">
              {reason.trim().length} / {REASON_MAX}
            </span>
          </div>

          {fieldError && (
            <p className="nx-field-error" role="alert">
              {fieldError}
            </p>
          )}
        </div>

        {formError && (
          <div className="vendor-dialog__error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="vendor-dialog__actions">
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>

          <button
            type="submit"
            className={`nx-btn nx-btn--${config.tone}`}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving…" : config.confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
