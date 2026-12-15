import Modal from "./Modal";

import "./confirm-dialog.css";

export function ConfirmDialog({
  isOpen,
  title = "Please confirm",
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
  isSubmitting = false,
  onConfirm,
  onClose,
  children,
}) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      {description && (
        <p className="nx-confirm-dialog__description">{description}</p>
      )}

      {children}

      <div className="nx-confirm-dialog__actions">
        <button
          type="button"
          className="nx-btn nx-btn--ghost"
          onClick={onClose}
          disabled={isSubmitting}
        >
          {cancelLabel}
        </button>

        <button
          type="button"
          className={`nx-btn ${
            tone === "danger" ? "nx-btn--danger" : "nx-btn--primary"
          }`}
          onClick={onConfirm}
          disabled={isSubmitting}
        >
          {isSubmitting ? "Working..." : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export default ConfirmDialog;
