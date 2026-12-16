import { AlertCircle, Banknote } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Modal } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { formatCurrency } from "../../../lib/formatCurrency";
import vendorService from "../../vendor/services/vendorService";
import { VENDOR_PAYOUT_METHODS } from "../../vendor/utils/payoutMethods";

import "./vendor-action-dialogs.css";

const REFERENCE_MIN = 3;
const REFERENCE_MAX = 120;
const NOTE_MAX = 500;
const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;
const MAX_PAYOUT_AMOUNT = 1000000000;

const createIdempotencyKey = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    ""
  );
};

export default function RecordPayoutDialog({
  isOpen,
  vendor,
  onClose,
  onUpdated,
}) {
  const amountId = useId();
  const methodId = useId();
  const referenceId = useId();
  const noteId = useId();

  const balances = vendor.balances || {};
  const available = Math.max(Number(balances.available) || 0, 0);

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // One Idempotency-Key per form attempt: reused when the same payload is
  // retried after a failure, regenerated if the payload changes.
  const attemptRef = useRef({ key: null, signature: null });

  const handleClose = () => {
    if (isSubmitting) return;
    onClose?.();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const trimmedAmount = amount.trim();
    const numericAmount = Number(trimmedAmount);
    const trimmedReference = reference.trim();
    const trimmedNote = note.trim();
    const errors = {};

    if (trimmedAmount === "") {
      errors.amount = "Enter the amount you are paying out.";
    } else if (
      !AMOUNT_PATTERN.test(trimmedAmount) ||
      !Number.isFinite(numericAmount)
    ) {
      errors.amount =
        "Enter a valid amount with numbers only and up to 2 decimal places.";
    } else if (numericAmount <= 0) {
      errors.amount = "Enter an amount greater than zero.";
    } else if (numericAmount > MAX_PAYOUT_AMOUNT) {
      errors.amount = `Amount cannot exceed ${formatCurrency(
        MAX_PAYOUT_AMOUNT
      )}.`;
    } else if (numericAmount > available + 0.000001) {
      errors.amount = `Amount cannot exceed the available balance of ${formatCurrency(
        available
      )}.`;
    }

    if (trimmedReference.length < REFERENCE_MIN) {
      errors.reference = `Reference must contain at least ${REFERENCE_MIN} characters.`;
    } else if (trimmedReference.length > REFERENCE_MAX) {
      errors.reference = `Reference cannot exceed ${REFERENCE_MAX} characters.`;
    }

    if (trimmedNote.length > NOTE_MAX) {
      errors.note = `Note cannot exceed ${NOTE_MAX} characters.`;
    }

    setFieldErrors(errors);
    setFormError("");

    if (Object.keys(errors).length > 0) return;

    const roundedAmount = Math.round(numericAmount * 100) / 100;
    const payload = {
      amount: roundedAmount,
      method,
      externalReference: trimmedReference,
    };

    if (trimmedNote) {
      payload.note = trimmedNote;
    }

    const signature = JSON.stringify([
      vendor._id,
      payload.amount,
      payload.method,
      payload.externalReference,
      payload.note || "",
    ]);

    if (
      !attemptRef.current.key ||
      attemptRef.current.signature !== signature
    ) {
      attemptRef.current = {
        key: createIdempotencyKey(),
        signature,
      };
    }

    setIsSubmitting(true);

    try {
      const result = await vendorService.recordAdminVendorPayout(
        vendor._id,
        payload,
        { "Idempotency-Key": attemptRef.current.key }
      );

      if (result?.replayed) {
        toast.info("This payout was already recorded.");
      } else {
        toast.success("Payout recorded successfully.");
      }

      onUpdated?.(result);
      onClose?.();
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        "We couldn't record this payout."
      );

      setFormError(message);
      toast.error(message);
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Record payout">
      <form className="vendor-dialog" onSubmit={handleSubmit} noValidate>
        <div className="vendor-dialog__balance">
          <div>
            <span className="vendor-dialog__callout-label">
              Available to pay out
            </span>
            <strong>{formatCurrency(available)}</strong>
          </div>

          <div className="vendor-dialog__balance-side">
            <span className="vendor-dialog__callout-label">Paid to date</span>
            <span>{formatCurrency(Number(balances.paid) || 0)}</span>
          </div>
        </div>

        <div className="vendor-dialog__grid">
          <div className="nx-field">
            <label className="nx-label" htmlFor={amountId}>
              Amount
            </label>

            <div className="vendor-dialog__input-wrap">
              <span
                className="vendor-dialog__affix vendor-dialog__affix--left"
                aria-hidden="true"
              >
                Rs
              </span>
              <input
                id={amountId}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className="nx-input vendor-dialog__input--prefix"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  if (fieldErrors.amount) {
                    setFieldErrors((previous) => ({
                      ...previous,
                      amount: "",
                    }));
                  }
                  if (formError) setFormError("");
                }}
                placeholder="0"
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.amount)}
                aria-describedby={`${amountId}-help`}
              />
            </div>

            <p className="nx-help" id={`${amountId}-help`}>
              Maximum {formatCurrency(available)}.
            </p>

            {fieldErrors.amount && (
              <p className="nx-field-error" role="alert">
                {fieldErrors.amount}
              </p>
            )}
          </div>

          <div className="nx-field">
            <label className="nx-label" htmlFor={methodId}>
              Method
            </label>

            <select
              id={methodId}
              className="nx-select"
              value={method}
              onChange={(event) => {
                setMethod(event.target.value);
                if (formError) setFormError("");
              }}
              disabled={isSubmitting}
            >
              {VENDOR_PAYOUT_METHODS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <p className="nx-help">How the money was sent.</p>
          </div>
        </div>

        <div className="nx-field">
          <label className="nx-label" htmlFor={referenceId}>
            Reference
          </label>

          <input
            id={referenceId}
            type="text"
            autoComplete="off"
            className="nx-input"
            value={reference}
            onChange={(event) => {
              setReference(event.target.value);
              if (fieldErrors.reference) {
                setFieldErrors((previous) => ({
                  ...previous,
                  reference: "",
                }));
              }
              if (formError) setFormError("");
            }}
            placeholder="Bank transaction ID, wallet ID or receipt number"
            maxLength={REFERENCE_MAX}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.reference)}
            aria-describedby={`${referenceId}-help`}
          />

          <p className="nx-help" id={`${referenceId}-help`}>
            Between {REFERENCE_MIN} and {REFERENCE_MAX} characters.
          </p>

          {fieldErrors.reference && (
            <p className="nx-field-error" role="alert">
              {fieldErrors.reference}
            </p>
          )}
        </div>

        <div className="nx-field">
          <label className="nx-label" htmlFor={noteId}>
            Note <span className="vendor-dialog__optional">Optional</span>
          </label>

          <textarea
            id={noteId}
            className="nx-textarea"
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              if (fieldErrors.note) {
                setFieldErrors((previous) => ({ ...previous, note: "" }));
              }
              if (formError) setFormError("");
            }}
            placeholder="Internal note about this payout…"
            maxLength={NOTE_MAX}
            rows={3}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.note)}
            aria-describedby={`${noteId}-help`}
          />

          <div className="vendor-dialog__meta" id={`${noteId}-help`}>
            <span>Visible to administrators on payout records.</span>
            <span className="vendor-dialog__counter">
              {note.trim().length} / {NOTE_MAX}
            </span>
          </div>

          {fieldErrors.note && (
            <p className="nx-field-error" role="alert">
              {fieldErrors.note}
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
            disabled={isSubmitting || available <= 0}
          >
            <Banknote size={16} aria-hidden="true" />
            {isSubmitting ? "Recording…" : "Record payout"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
