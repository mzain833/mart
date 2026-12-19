
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Mail,
  Send,
} from "lucide-react";

import MainLayout from "../../../layouts/MainLayout";
import useAccount from "../hooks/useAccount";
import { validateEmail } from "../utils/accountValidation";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import "../account.css";

const ForgotPasswordPage = () => {
  const { requestPasswordReset } = useAccount();

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    const validationError = validateEmail(email);
    setError(validationError);

    if (validationError) return;

    setSubmitting(true);

    try {
      await requestPasswordReset(email);
      setError("");
      setSuccess(true);
    } catch (requestError) {
      setError(
        getApiErrorMessage(
          requestError,
          "Unable to process your request. Please try again."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MainLayout>
      <main className="auth-page">
        <section className="auth-card">
          <div className="auth-brand-mark">N</div>

          <span className="account-eyebrow">ACCOUNT RECOVERY</span>
          <h1>Forgot Password?</h1>
          <p className="auth-description">
            Enter your registered email address and we&apos;ll send you a
            secure link to reset your password.
          </p>

          {success ? (
            <div className="auth-recovery-success">
              <div
                className="auth-success-message"
                role="status"
                aria-live="polite"
              >
                <div className="auth-success-heading">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <strong>Check your inbox</strong>
                </div>
                <p>
                  If an account exists for{" "}
                  <span className="auth-success-email">
                    {email.trim()}
                  </span>
                  , we&apos;ve sent a password reset link. The link expires
                  in 30 minutes and can be used once.
                </p>
                <p>
                  Didn&apos;t receive it? Check your spam or junk folder
                  before requesting another link.
                </p>
              </div>

              <Link
                to="/login"
                className="account-primary-button auth-submit"
              >
                Back to Sign In
              </Link>

              <button
                type="button"
                className="auth-text-button"
                onClick={() => {
                  setSuccess(false);
                  setError("");
                }}
              >
                Use a different email address
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <div className="account-form-field">
                <label htmlFor="recovery-email">Email Address</label>
                <div className="auth-input-wrapper">
                  <Mail size={18} aria-hidden="true" />
                  <input
                    id="recovery-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={254}
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (error) setError("");
                    }}
                    aria-invalid={Boolean(error)}
                    aria-describedby={
                      error ? "recovery-email-error" : undefined
                    }
                  />
                </div>
                {error && (
                  <span
                    id="recovery-email-error"
                    className="account-error"
                    role="alert"
                  >
                    {error}
                  </span>
                )}
              </div>

              <button
                type="submit"
                className="account-primary-button auth-submit"
                disabled={submitting}
                aria-busy={submitting}
              >
                <Send size={17} aria-hidden="true" />
                {submitting ? "Sending..." : "Send Reset Link"}
              </button>
            </form>
          )}

          {!success && (
            <Link to="/login" className="auth-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Sign In
            </Link>
          )}
        </section>
      </main>
    </MainLayout>
  );
};

export default ForgotPasswordPage;
