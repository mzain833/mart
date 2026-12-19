import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import MainLayout from "../../../layouts/MainLayout";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import useAccount from "../hooks/useAccount";
import { validateResetPassword } from "../utils/accountValidation";
import "../account.css";

const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

const ResetPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const { resetPassword } = useAccount();
  const token = searchParams.get("token")?.trim() || "";
  const hasValidTokenFormat = TOKEN_PATTERN.test(token);

  const [values, setValues] = useState({
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  // Remove the one-time token from the address bar and history once the reset
  // succeeds so it cannot be reused, bookmarked or seen by later users.
  useEffect(() => {
    if (!success || !window.location.search) {
      return;
    }

    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.hash}`
    );
  }, [success]);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: "" }));

    if (generalError) {
      setGeneralError("");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const validationErrors = validateResetPassword(values);

    setErrors(validationErrors);
    setGeneralError("");

    if (Object.keys(validationErrors).length) {
      return;
    }

    setSubmitting(true);

    try {
      await resetPassword({
        token,
        password: values.password,
        confirmPassword: values.confirmPassword,
      });
      setValues({ password: "", confirmPassword: "" });
      setSuccess(true);
    } catch (error) {
      setGeneralError(
        getApiErrorMessage(
          error,
          "Unable to reset your password. Please try again."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <MainLayout>
        <main className="auth-page">
          <section className="auth-card">
            <div
              className="auth-success-icon"
              aria-hidden="true"
            >
              <CheckCircle2 size={24} />
            </div>

            <span className="account-eyebrow">
              PASSWORD UPDATED
            </span>
            <h1>Password reset complete</h1>
            <p className="auth-description">
              Your password has been updated successfully. For
              security, all previous sessions have been signed out.
            </p>

            <Link
              to="/login"
              className="account-primary-button auth-submit"
            >
              Continue to Sign In
            </Link>
          </section>
        </main>
      </MainLayout>
    );
  }

  if (!hasValidTokenFormat) {
    return (
      <MainLayout>
        <main className="auth-page">
          <section className="auth-card">
            <div className="auth-brand-mark">N</div>

            <span className="account-eyebrow">
              ACCOUNT RECOVERY
            </span>
            <h1>Reset link invalid</h1>
            <p className="auth-description">
              This password reset link is invalid, expired, or
              incomplete. Request a new link to continue.
            </p>

            <Link
              to="/forgot-password"
              className="account-primary-button auth-submit"
            >
              Request New Reset Link
            </Link>

            <Link to="/login" className="auth-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Sign In
            </Link>
          </section>
        </main>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <main className="auth-page">
        <section className="auth-card">
          <div className="auth-brand-mark">N</div>

          <span className="account-eyebrow">ACCOUNT RECOVERY</span>
          <h1>Choose a new password</h1>
          <p className="auth-description">
            Create a new password for your NexaMart account. You
            will use it to sign in from now on.
          </p>

          <form onSubmit={handleSubmit} noValidate>
            <div className="account-form-field">
              <label htmlFor="reset-password">New Password</label>
              <div className="auth-input-wrapper">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  id="reset-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={128}
                  value={values.password}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password
                      ? "reset-password-error"
                      : "reset-password-note"
                  }
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() =>
                    setShowPassword((visible) => !visible)
                  }
                  aria-label={
                    showPassword
                      ? "Hide new password"
                      : "Show new password"
                  }
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password ? (
                <span
                  id="reset-password-error"
                  className="account-error"
                  role="alert"
                >
                  {errors.password}
                </span>
              ) : (
                <span
                  id="reset-password-note"
                  className="account-field-note"
                >
                  Use at least 8 characters.
                </span>
              )}
            </div>

            <div className="account-form-field">
              <label htmlFor="reset-confirm-password">
                Confirm New Password
              </label>
              <div className="auth-input-wrapper">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  id="reset-confirm-password"
                  name="confirmPassword"
                  type={
                    showConfirmPassword ? "text" : "password"
                  }
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={128}
                  value={values.confirmPassword}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={
                    errors.confirmPassword
                      ? "reset-confirm-password-error"
                      : undefined
                  }
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() =>
                    setShowConfirmPassword((visible) => !visible)
                  }
                  aria-label={
                    showConfirmPassword
                      ? "Hide password confirmation"
                      : "Show password confirmation"
                  }
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.confirmPassword && (
                <span
                  id="reset-confirm-password-error"
                  className="account-error"
                  role="alert"
                >
                  {errors.confirmPassword}
                </span>
              )}
            </div>

            {generalError && (
              <p className="account-error auth-form-error" role="alert">
                {generalError}
              </p>
            )}

            <button
              type="submit"
              className="account-primary-button auth-submit"
              disabled={submitting}
              aria-busy={submitting}
            >
              <ShieldCheck size={17} aria-hidden="true" />
              {submitting ? "Updating Password..." : "Update Password"}
            </button>
          </form>

          <div className="auth-link-stack">
            <Link to="/forgot-password" className="auth-back-link">
              Request a new reset link
            </Link>
            <Link to="/login" className="auth-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Sign In
            </Link>
          </div>
        </section>
      </main>
    </MainLayout>
  );
};

export default ResetPasswordPage;
