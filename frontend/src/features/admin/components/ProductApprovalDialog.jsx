import {
  AlertCircle,
  CheckCircle2,
  Package,
  XCircle,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Modal, StatusBadge } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import adminProductService from "../services/adminProductService";

import "./vendor-action-dialogs.css";
import "./product-approval-dialog.css";

const REASON_MIN = 5;
const REASON_MAX = 1000;

const getApprovalStatus = (product) =>
  product?.approvalStatus || "approved";

const ProductApprovalDialog = ({
  isOpen,
  product,
  onClose,
  onUpdated,
}) => {
  const decisionLabelId = useId();
  const reasonId = useId();
  const approveButtonRef = useRef(null);

  const [mode, setMode] = useState("approve");
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const productId = product?._id;
  const approvalStatus = getApprovalStatus(product);
  const revisionPending =
    product?.pendingRevision?.status === "pending";

  useEffect(() => {
    if (!isOpen || !productId) return undefined;

    const frame = window.requestAnimationFrame(() => {
      approveButtonRef.current?.focus();
    });

    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, productId]);

  const handleClose = () => {
    if (isSubmitting) return;
    onClose?.();
  };

  const handleModeChange = (nextMode) => {
    if (isSubmitting || nextMode === mode) return;

    setMode(nextMode);
    setFieldError("");
    setFormError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting || !product) return;

    const trimmedReason = reason.trim();
    let nextFieldError = "";

    if (mode === "reject") {
      if (trimmedReason.length < REASON_MIN) {
        nextFieldError = `Add a rejection reason of at least ${REASON_MIN} characters so the vendor knows what to fix.`;
      } else if (trimmedReason.length > REASON_MAX) {
        nextFieldError = `The reason cannot exceed ${REASON_MAX} characters.`;
      }
    } else if (
      trimmedReason.length > 0 &&
      trimmedReason.length < REASON_MIN
    ) {
      nextFieldError = `Add at least ${REASON_MIN} characters or leave the note blank.`;
    } else if (trimmedReason.length > REASON_MAX) {
      nextFieldError = `The note cannot exceed ${REASON_MAX} characters.`;
    }

    setFieldError(nextFieldError);
    setFormError("");

    if (nextFieldError) return;

    const payload = {
      status: mode === "approve" ? "approved" : "rejected",
    };

    if (trimmedReason) {
      payload.reason = trimmedReason;
    }

    setIsSubmitting(true);

    try {
      const updatedProduct =
        await adminProductService.updateProductApproval(
          product._id,
          payload
        );

      let successMessage;

      if (revisionPending) {
        successMessage =
          mode === "approve"
            ? "Revision approved."
            : "Revision rejected.";
      } else {
        successMessage =
          mode === "approve"
            ? "Product approved."
            : "Product rejected.";
      }

      toast.success(successMessage);
      onUpdated?.(updatedProduct);
      onClose?.();
    } catch (requestError) {
      const message = getApiErrorMessage(
        requestError,
        "We couldn't update this product's approval status."
      );

      setFormError(message);
      toast.error(message);
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={revisionPending ? "Review product revision" : "Review product"}
    >
      {product && (
        <form
          className="vendor-dialog product-approval-dialog"
          onSubmit={handleSubmit}
          noValidate
        >
          <div className="product-approval-dialog__product">
            {product.image ? (
              <span className="product-approval-dialog__thumb">
                <img src={product.image} alt="" />
              </span>
            ) : (
              <span
                className="product-approval-dialog__thumb"
                aria-hidden="true"
              >
                <Package size={22} />
              </span>
            )}

            <div className="product-approval-dialog__identity">
              <span className="vendor-dialog__callout-label">Product</span>
              <strong>{product.name}</strong>
              <span>
                SKU {product.sku || "-"} ·{" "}
                {product.category || "Uncategorized"}
              </span>
            </div>

            <StatusBadge status={approvalStatus} size="sm" />
          </div>

          {revisionPending && (
            <div className="vendor-dialog__callout product-approval-dialog__revision">
              <span className="vendor-dialog__callout-label">
                Pending revision
              </span>
              <p>
                The vendor submitted updates to{" "}
                <strong>
                  {product.pendingRevision.name || product.name}
                </strong>
                . Approving applies them to the live listing; rejecting
                keeps the current listing live.
              </p>
            </div>
          )}

          <div className="nx-field">
            <span className="nx-label" id={decisionLabelId}>
              Decision
            </span>

            <div
              className="product-approval-dialog__modes"
              role="group"
              aria-labelledby={decisionLabelId}
            >
              <button
                ref={approveButtonRef}
                type="button"
                className={`product-approval-dialog__mode product-approval-dialog__mode--approve ${
                  mode === "approve" ? "is-active" : ""
                }`}
                aria-pressed={mode === "approve"}
                onClick={() => handleModeChange("approve")}
                disabled={isSubmitting}
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>
                  <strong>Approve</strong>
                  <small>
                    {revisionPending
                      ? "Apply the pending changes"
                      : "Publish to the storefront"}
                  </small>
                </span>
              </button>

              <button
                type="button"
                className={`product-approval-dialog__mode product-approval-dialog__mode--reject ${
                  mode === "reject" ? "is-active" : ""
                }`}
                aria-pressed={mode === "reject"}
                onClick={() => handleModeChange("reject")}
                disabled={isSubmitting}
              >
                <XCircle size={18} aria-hidden="true" />
                <span>
                  <strong>Reject</strong>
                  <small>Requires a reason</small>
                </span>
              </button>
            </div>

            <p className="product-approval-dialog__description">
              {mode === "approve"
                ? revisionPending
                  ? "The new name, description, images and category replace the live listing."
                  : "The product becomes visible in the storefront once its vendor is approved."
                : "The vendor will see this reason on the product and must fix and resubmit it."}
            </p>
          </div>

          <div className="nx-field">
            <label className="nx-label" htmlFor={reasonId}>
              {mode === "reject" ? "Rejection reason" : "Review note"}
              <span
                className={
                  mode === "reject"
                    ? "vendor-dialog__required"
                    : "vendor-dialog__optional"
                }
              >
                {mode === "reject" ? "Required" : "Optional"}
              </span>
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
              placeholder={
                mode === "reject"
                  ? "Explain what needs to change before this product can be approved."
                  : "Optional note for the vendor (5 to 1000 characters)."
              }
              maxLength={REASON_MAX}
              rows={4}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={`${reasonId}-help`}
              required={mode === "reject"}
            />

            <div className="vendor-dialog__meta" id={`${reasonId}-help`}>
              <span>
                {mode === "reject"
                  ? "Shared with the vendor on their product list."
                  : "Leave blank or add at least 5 characters."}
              </span>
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
              className={`nx-btn ${
                mode === "reject"
                  ? "nx-btn--danger"
                  : "nx-btn--primary"
              }`}
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Saving..."
                : mode === "reject"
                  ? revisionPending
                    ? "Reject revision"
                    : "Reject product"
                  : revisionPending
                    ? "Approve revision"
                    : "Approve product"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export default ProductApprovalDialog;
