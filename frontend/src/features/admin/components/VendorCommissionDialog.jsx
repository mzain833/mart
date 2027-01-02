import { AlertCircle, BadgePercent } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Modal } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";
import {
  formatVendorCommission,
  percentToRate,
  rateToPercentInput,
} from "../utils/vendorAdminUtils";

import "./vendor-action-dialogs.css";

const PERCENT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;
const REASON_MIN = 5;
const REASON_MAX = 1000;

export default function VendorCommissionDialog({
  isOpen,
  vendor,
  onClose,
  onUpdated,
}) {
  const percentId = useId();
  const reasonId = useId();

  const [percent, setPercent] = useState(() =>
    rateToPercentInput(vendor.commissionRate)
  );
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const trimmedPercent = percent.trim();
  const numericPercent = Number(trimmedPercent);
  const isInherited = trimmedPercent === "";
  const isPreviewValid =
    !isInherited &&
    PERCENT_PATTERN.test(trimmedPercent) &&
    Number.isFinite(numericPercent) &&
    numericPercent >= 0 &&
    numericPercent <= 100;
  const previewRate = isPreviewValid
    ? percentToRate(trimmedPercent)
    : null;

  const handleClose = () => {
    if (isSubmitting) return;
    onClose?.();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const trimmedPercent = percent.trim();
    const trimmedReason = reason.trim();
    const errors = {};

    if (
      trimmedPercent !== "" &&
      (!PERCENT_PATTERN.test(trimmedPercent) ||
        !Number.isFinite(numericPercent) ||
        numericPercent < 0 ||
        numericPercent > 100)
    ) {
      errors.percent =
        "Enter a percentage from 0 to 100 with at most 2 decimal places, or leave blank to inherit.";
    }

    if (trimmedReason.length > REASON_MAX) {
      errors.reason = `The reason cannot exceed ${REASON_MAX} characters.`;
    } else if (trimmedReason.length > 0 && trimmedReason.length < REASON_MIN) {
      errors.reason = `Use at least ${REASON_MIN} characters, or leave the reason blank.`;
    }

    setFieldErrors(errors);
    setFormError("");

    if (Object.keys(errors).length > 0) return;

    const nextRate = trimmedPercent
      ? percentToRate(trimmedPercent)
      : null;
    const previousRate =
      vendor.commissionRate === null ||
      vendor.commissionRate === undefined
        ? null
        : Number(vendor.commissionRate) || 0;
    const payload = { commissionRate: nextRate };

    if (trimmedReason) {
      payload.reason = trimmedReason;
    }

    setIsSubmitting(true);

    try {
      const result = await vendorService.updateAdminVendorCommission(
        vendor._id,
        payload
      );

      const returnedValue = result?.vendor?.commissionRate;
      const finalRate =
        returnedValue === null || returnedValue === undefined
          ? null
          : Number(returnedValue);
      const unchanged =
        (finalRate === null && previousRate === null) ||
        (finalRate !== null &&
          previousRate !== null &&
          Number.isFinite(finalRate) &&
          Math.abs(finalRate - previousRate) < 0.000001);

      if (unchanged) {
        toast.info("Vendor commission is unchanged.");
      } else if (finalRate === null) {
        toast.success(
          "Vendor commission now inherits category and platform rates."
        );
      } else {
        toast.success(
          `Commission updated to ${formatVendorCommission(finalRate)}.`
        );
      }

      onUpdated?.();
      onClose?.();
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        "We couldn't update this vendor's commission."
      );

      setFormError(message);
      toast.error(message);
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Change commission">
      <form className="vendor-dialog" onSubmit={handleSubmit} noValidate>
        <div className="vendor-dialog__intro-row">
          <span
            className="vendor-dialog__intro-icon vendor-dialog__intro-icon--gold"
            aria-hidden="true"
          >
            <BadgePercent size={18} />
          </span>
          <p className="vendor-dialog__intro">
            Commission applies to future delivered items. Existing order items
            keep the rate they were placed with.
          </p>
        </div>

        <div className="vendor-dialog__callout">
          <div className="vendor-dialog__stat-grid">
            <div className="vendor-dialog__stat">
              <span className="vendor-dialog__callout-label">Current rate</span>
              <strong>{formatVendorCommission(vendor.commissionRate)}</strong>
            </div>

            <div className="vendor-dialog__stat">
              <span className="vendor-dialog__callout-label">New rate</span>
              <strong>
                {isInherited
                  ? "Inherited"
                  : previewRate === null
                    ? "—"
                    : formatVendorCommission(previewRate)}
              </strong>
            </div>
          </div>
        </div>

        <div className="nx-field">
          <label className="nx-label" htmlFor={percentId}>
            Commission percentage
          </label>

          <div className="vendor-dialog__input-wrap">
            <input
              id={percentId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="nx-input vendor-dialog__input--suffix"
              value={percent}
              onChange={(event) => {
                setPercent(event.target.value);
                if (fieldErrors.percent) {
                  setFieldErrors((previous) => ({
                    ...previous,
                    percent: "",
                  }));
                }
                if (formError) setFormError("");
              }}
              placeholder="e.g. 12 (blank inherits)"
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.percent)}
              aria-describedby={`${percentId}-help`}
            />
            <span className="vendor-dialog__affix vendor-dialog__affix--right" aria-hidden="true">
              %
            </span>
          </div>

          <p className="nx-help" id={`${percentId}-help`}>
            {isInherited
              ? "Leave blank to remove the vendor override. The product category rate applies first, then the platform default."
              : previewRate === null
                ? "Enter a value between 0 and 100. NexaMart keeps this share of each delivered item's subtotal."
                : `NexaMart keeps ${formatVendorCommission(
                    previewRate
                  )} and the vendor receives ${formatVendorCommission(
                    1 - previewRate
                  )} of each delivered item's subtotal.`}
          </p>

          {fieldErrors.percent && (
            <p className="nx-field-error" role="alert">
              {fieldErrors.percent}
            </p>
          )}
        </div>

        <div className="nx-field">
          <label className="nx-label" htmlFor={reasonId}>
            Reason <span className="vendor-dialog__optional">Optional</span>
          </label>

          <textarea
            id={reasonId}
            className="nx-textarea"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (fieldErrors.reason) {
                setFieldErrors((previous) => ({ ...previous, reason: "" }));
              }
              if (formError) setFormError("");
            }}
            placeholder="Share why this rate is changing (optional)…"
            maxLength={REASON_MAX}
            rows={3}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.reason)}
            aria-describedby={`${reasonId}-help`}
          />

          <div className="vendor-dialog__meta" id={`${reasonId}-help`}>
            <span>If provided, use 5 to {REASON_MAX} characters.</span>
            <span className="vendor-dialog__counter">
              {reason.trim().length} / {REASON_MAX}
            </span>
          </div>

          {fieldErrors.reason && (
            <p className="nx-field-error" role="alert">
              {fieldErrors.reason}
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
            className="nx-btn nx-btn--primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving…" : "Save commission"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
