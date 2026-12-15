import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
  PackageCheck,
  ShieldCheck,
  Store,
  TrendingUp,
} from "lucide-react";

import MainLayout from "../../../layouts/MainLayout";
import useAccount from "../../account/hooks/useAccount";
import { StatusBadge } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { isAdminOrSuperAdmin, isVendor } from "../../../lib/roles";
import vendorService from "../services/vendorService";

import "./vendor-apply.css";

const BENEFITS = [
  {
    icon: Store,
    title: "Your own storefront",
    description:
      "Present your catalogue with your own imagery, pricing and merchandising.",
  },
  {
    icon: TrendingUp,
    title: "Earnings you can follow",
    description:
      "See gross sales, commission and net earnings in one clear ledger.",
  },
  {
    icon: PackageCheck,
    title: "Fulfilment on your terms",
    description:
      "Manage orders and update item statuses from a single vendor workspace.",
  },
];

const STEPS = [
  {
    number: "01",
    title: "Apply",
    description: "Share the business name you want to sell under.",
  },
  {
    number: "02",
    title: "Review",
    description: "Our team reviews every application before a storefront goes live.",
  },
  {
    number: "03",
    title: "Start selling",
    description: "Once approved, your vendor workspace unlocks instantly.",
  },
];

const validateBusinessName = (value) => {
  const normalized = value.trim();

  if (normalized.length < 2) {
    return "Enter at least 2 characters.";
  }

  if (normalized.length > 160) {
    return "Use 160 characters or fewer.";
  }

  return "";
};

const VendorApplyPage = () => {
  const navigate = useNavigate();
  const {
    currentUser,
    isAuthenticated,
    isLoading,
    refresh,
  } = useAccount();

  const [businessName, setBusinessName] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  if (!isLoading && !isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: "/vendor/apply" }} />;
  }

  if (!isLoading && isVendor(currentUser)) {
    return <Navigate to="/vendor" replace />;
  }

  const administratorName =
    currentUser?.fullName || currentUser?.name || "";
  const initial = administratorName.charAt(0).toUpperCase() || "N";

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submitting) return;

    const validationMessage = validateBusinessName(businessName);

    setFieldError(validationMessage);
    setFormError("");

    if (validationMessage) return;

    setSubmitting(true);

    try {
      const vendor = await vendorService.applyForVendor({
        businessName: businessName.trim(),
      });

      setSubmitted({
        businessName: vendor?.businessName || businessName.trim(),
        duplicate: false,
      });
      setStatusMessage("");
    } catch (error) {
      if (error?.response?.status === 409) {
        setSubmitted({
          businessName: businessName.trim(),
          duplicate: true,
        });
        setStatusMessage("");
      } else {
        setFormError(
          getApiErrorMessage(
            error,
            "We couldn't submit your application. Please try again."
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    if (checking) return;

    setChecking(true);
    setStatusMessage("");

    try {
      const user = await refresh();

      if (isVendor(user)) {
        navigate("/vendor", { replace: true });
        return;
      }

      if (!user) {
        setStatusMessage(
          "We couldn't verify your session. Please sign in again to check your status."
        );
        return;
      }

      if (isAdminOrSuperAdmin(user)) {
        setStatusMessage(
          "This account has administrator access, so a vendor application is not required."
        );
        return;
      }

      setStatusMessage(
        "Your application is still under review. We'll email you as soon as it's approved."
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <MainLayout>
      <main className="vendor-apply">
        <div className="vendor-apply__shell">
          <section className="vendor-apply__intro">
            <span className="nx-eyebrow">NexaMart marketplace</span>

            <h1 className="vendor-apply__title">
              Sell on <em>NexaMart</em>
            </h1>

            <p className="vendor-apply__lede">
              Join a marketplace built for considered brands. Bring your
              catalogue, reach NexaMart customers and run your storefront from
              one calm workspace.
            </p>

            <ul className="vendor-apply__benefits">
              {BENEFITS.map((benefit) => {
                const Icon = benefit.icon;

                return (
                  <li
                    className="vendor-apply__benefit"
                    key={benefit.title}
                  >
                    <span className="vendor-apply__benefit-icon">
                      <Icon size={19} />
                    </span>

                    <div>
                      <strong>{benefit.title}</strong>
                      <p>{benefit.description}</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="vendor-apply__steps">
              <span className="vendor-apply__steps-label">How it works</span>

              <ol>
                {STEPS.map((step) => (
                  <li key={step.number}>
                    <span className="vendor-apply__step-number">
                      {step.number}
                    </span>
                    <strong>{step.title}</strong>
                    <p>{step.description}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <aside className="vendor-apply__panel-wrap">
            {isLoading ? (
              <div className="vendor-apply__panel vendor-apply__loading">
                <LoaderCircle
                  size={22}
                  className="vendor-apply__spinner"
                />
                <span role="status">Preparing your application...</span>
              </div>
            ) : isAdminOrSuperAdmin(currentUser) ? (
              <div className="vendor-apply__panel vendor-apply__notice">
                <span className="vendor-apply__notice-icon">
                  <ShieldCheck size={22} />
                </span>

                <span className="nx-eyebrow">Administrator account</span>
                <h2>You already have workspace access</h2>
                <p>
                  Vendor applications are for customer accounts. Your
                  administrator workspace is where vendors are reviewed and
                  managed.
                </p>

                <Link to="/admin" className="nx-btn nx-btn--primary">
                  Go to admin workspace
                  <ArrowRight size={16} />
                </Link>
              </div>
            ) : submitted ? (
              <div className="vendor-apply__panel vendor-apply__received">
                <span className="vendor-apply__received-icon">
                  <CheckCircle2 size={26} />
                </span>

                <span className="nx-eyebrow">
                  {submitted.duplicate
                    ? "Already on file"
                    : "Application received"}
                </span>

                <h2>
                  {submitted.duplicate
                    ? "Your application is already with us"
                    : "Thank you — we're reviewing your storefront"}
                </h2>

                <p>
                  {submitted.duplicate
                    ? `A vendor application for ${submitted.businessName} is already on file for this account. You can check its progress below.`
                    : `We have received your application for ${submitted.businessName}. Our team will review it and notify you by email once a decision is made.`}
                </p>

                <div className="vendor-apply__status-row">
                  <span>Current status</span>
                  <StatusBadge status="pending" />
                </div>

                <ol className="vendor-apply__next-steps">
                  <li>
                    <strong>Review</strong>
                    <span>
                      Our team checks your application and business name.
                    </span>
                  </li>
                  <li>
                    <strong>Approval</strong>
                    <span>
                      Once approved, your vendor workspace and storefront
                      unlock.
                    </span>
                  </li>
                </ol>

                <div className="vendor-apply__received-actions">
                  <button
                    type="button"
                    className="nx-btn nx-btn--primary"
                    onClick={handleCheckStatus}
                    disabled={checking}
                  >
                    {checking ? (
                      <>
                        <LoaderCircle
                          size={16}
                          className="vendor-apply__spinner"
                        />
                        Checking status...
                      </>
                    ) : (
                      "Check my status"
                    )}
                  </button>

                  <Link to="/" className="nx-btn nx-btn--ghost">
                    Back to the store
                  </Link>
                </div>

                {statusMessage && (
                  <p
                    className="vendor-apply__status-message"
                    role="status"
                    aria-live="polite"
                  >
                    {statusMessage}
                  </p>
                )}
              </div>
            ) : (
              <div className="vendor-apply__panel">
                <span className="nx-eyebrow">Vendor application</span>
                <h2>Request your storefront</h2>
                <p className="vendor-apply__panel-lede">
                  Tell us the name you would like to sell under. Every
                  application is reviewed by the NexaMart team.
                </p>

                {administratorName && (
                  <div className="vendor-apply__identity">
                    <span className="vendor-apply__avatar">{initial}</span>

                    <div>
                      <strong>{administratorName}</strong>
                      <span>{currentUser?.email || "Signed in"}</span>
                    </div>

                    <span className="vendor-apply__identity-chip">
                      Signed in
                    </span>
                  </div>
                )}

                <form
                  className="vendor-apply__form"
                  onSubmit={handleSubmit}
                  noValidate
                >
                  <div className="nx-field">
                    <label className="nx-label" htmlFor="vendor-business-name">
                      Business name
                    </label>

                    <input
                      id="vendor-business-name"
                      name="businessName"
                      type="text"
                      className="nx-input"
                      value={businessName}
                      onChange={(event) => {
                        setBusinessName(event.target.value);
                        setFieldError("");
                        setFormError("");
                      }}
                      placeholder="e.g. Atelier Noor"
                      autoComplete="organization"
                      maxLength={160}
                      aria-invalid={Boolean(fieldError)}
                      aria-describedby="vendor-business-name-help vendor-business-name-error"
                      required
                    />

                    <p className="nx-help" id="vendor-business-name-help">
                      This is the name customers will see across NexaMart.
                    </p>

                    {fieldError && (
                      <p
                        className="nx-field-error"
                        id="vendor-business-name-error"
                        role="alert"
                      >
                        {fieldError}
                      </p>
                    )}
                  </div>

                  {formError && (
                    <div className="vendor-apply__alert" role="alert">
                      {formError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="nx-btn nx-btn--primary vendor-apply__submit"
                    disabled={submitting}
                  >
                    {submitting ? (
                      <>
                        <LoaderCircle
                          size={16}
                          className="vendor-apply__spinner"
                        />
                        Submitting application...
                      </>
                    ) : (
                      <>
                        Submit application
                        <ArrowRight size={17} />
                      </>
                    )}
                  </button>

                  <p className="vendor-apply__fineprint">
                    <ShieldCheck size={15} />
                    Your details stay private. Applications are reviewed by the
                    NexaMart team before any storefront goes live.
                  </p>
                </form>

                <div className="vendor-apply__already">
                  <span>Already applied?</span>

                  <button
                    type="button"
                    className="vendor-apply__status-link"
                    onClick={handleCheckStatus}
                    disabled={checking}
                  >
                    {checking ? (
                      <>
                        <LoaderCircle
                          size={14}
                          className="vendor-apply__spinner"
                        />
                        Checking...
                      </>
                    ) : (
                      "Check my application status"
                    )}
                  </button>
                </div>

                {statusMessage && (
                  <p
                    className="vendor-apply__status-message"
                    role="status"
                    aria-live="polite"
                  >
                    {statusMessage}
                  </p>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>
    </MainLayout>
  );
};

export default VendorApplyPage;
