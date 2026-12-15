import { AlertCircle, RefreshCw } from "lucide-react";

import { getApiErrorMessage } from "../../lib/apiErrors";

import "./error-state.css";

export function ErrorState({
  title = "Something went wrong",
  description,
  error,
  message,
  onRetry,
  retryLabel = "Try again",
  className = "",
}) {
  const errorMessage =
    message || (error ? getApiErrorMessage(error) : null) || description;

  return (
    <div
      className={`nx-error-state ${className}`}
      role="alert"
      aria-live="polite"
    >
      <span className="nx-error-state__icon" aria-hidden="true">
        <AlertCircle size={24} />
      </span>

      <h2 className="nx-error-state__title">{title}</h2>

      {errorMessage && (
        <p className="nx-error-state__description">{errorMessage}</p>
      )}

      {onRetry && (
        <button
          type="button"
          className="nx-btn nx-btn--gold nx-error-state__retry"
          onClick={onRetry}
        >
          <RefreshCw size={16} />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export default ErrorState;
