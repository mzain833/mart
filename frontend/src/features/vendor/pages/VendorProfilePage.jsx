import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  BadgePercent,
  CalendarDays,
  Check,
  Copy,
  LoaderCircle,
  ShieldCheck,
  Store,
} from "lucide-react";

import {
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import useVendorProfile from "../hooks/useVendorProfile";
import vendorService from "../services/vendorService";

import "./vendor-profile.css";

const NAME_MAX = 160;

const PERCENT_FORMATTER = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 2,
});

const MEMBER_SINCE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "long",
  year: "numeric",
});

const STATUS_NOTES = {
  pending:
    "Your application is under review. Your storefront goes live once the NexaMart team approves it.",
  approved:
    "Your storefront is approved and visible to NexaMart customers.",
  suspended:
    "Your storefront is currently suspended. Contact the NexaMart team to restore access.",
  rejected:
    "Your application was not approved. Re-apply from the vendor application page to be reviewed again.",
};

const formatCommission = (rate) => {
  if (rate === null || rate === undefined) {
    return "Platform default";
  }

  const percent = Number(rate) * 100;

  return Number.isFinite(percent)
    ? `${PERCENT_FORMATTER.format(percent)}%`
    : "—";
};

const formatMemberSince = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : MEMBER_SINCE_FORMATTER.format(date);
};

const validateBusinessName = (value) => {
  if (value.length < 2) {
    return "Enter at least 2 characters.";
  }

  if (value.length > NAME_MAX) {
    return `Use ${NAME_MAX} characters or fewer.`;
  }

  return "";
};

const copyToClipboard = async (text) => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path (older browsers, restricted contexts).
    }
  }

  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.top = "-1000px";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();

    const copied = document.execCommand("copy");
    document.body.removeChild(field);

    return copied;
  } catch {
    return false;
  }
};

const VendorProfilePage = () => {
  const { profile, isLoading, error, notEnabled, refetch, setProfile } =
    useVendorProfile();

  const [businessName, setBusinessName] = useState(null);
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const currentName = profile?.businessName || "";
  const nameValue = businessName ?? currentName;
  const isDirty = nameValue.trim() !== currentName;
  const initial = (currentName || "N").charAt(0).toUpperCase();

  const handleNameChange = (event) => {
    setBusinessName(event.target.value);
    setFieldError("");
    setFormError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSaving) return;

    const trimmedName = nameValue.trim();
    const validationMessage = validateBusinessName(trimmedName);

    setFieldError(validationMessage);
    setFormError("");

    if (validationMessage) return;

    if (!isDirty) return;

    setIsSaving(true);

    try {
      const updated = await vendorService.updateProfile({
        businessName: trimmedName,
      });

      setProfile(updated ?? profile);
      setBusinessName(null);
      toast.success("Business name updated.");
    } catch (requestError) {
      const message = getApiErrorMessage(
        requestError,
        "We couldn't save your changes."
      );

      setFormError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopySlug = async () => {
    if (!profile?.slug) return;

    const didCopy = await copyToClipboard(profile.slug);

    if (!didCopy) {
      toast.error("Copy is not available in this browser.");
      return;
    }

    setCopied(true);
    toast.success("Storefront slug copied.");
    window.setTimeout(() => setCopied(false), 2000);
  };

  if (notEnabled) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Vendor studio"
          title="Profile"
          subtitle="Your storefront identity and marketplace terms."
        />

        <div className="vendor-profile__notice">
          <span className="vendor-profile__notice-icon">
            <Store size={22} />
          </span>

          <div>
            <h2>Vendor self-service is not enabled yet</h2>
            <p>
              The marketplace team has not switched on the vendor workspace for
              this environment, so your profile cannot be loaded right now.
              Nothing has changed on your account.
            </p>

            <button
              type="button"
              className="nx-btn nx-btn--gold"
              onClick={refetch}
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Vendor studio"
          title="Profile"
          subtitle="Your storefront identity and marketplace terms."
        />

        <ErrorState
          title="We couldn't load your profile"
          message={error}
          onRetry={refetch}
        />
      </div>
    );
  }

  return (
    <div className="nx-page vendor-profile">
      <PageHeader
        eyebrow="Vendor studio"
        title="Profile"
        subtitle="Your storefront identity and the terms you trade under."
      />

      <div className="vendor-profile__layout">
        <div className="vendor-profile__main">
          <section
            className="vendor-profile__hero"
            aria-label="Storefront identity"
          >
            <span className="vendor-profile__monogram" aria-hidden="true">
              {isLoading ? "" : initial}
            </span>

            <div className="vendor-profile__hero-body">
              {isLoading ? (
                <>
                  <Skeleton variant="title" width="220px" height="26px" />
                  <Skeleton variant="text" width="160px" />
                </>
              ) : (
                <>
                  <h2>{currentName || "Your storefront"}</h2>

                  <div className="vendor-profile__hero-meta">
                    <span className="vendor-profile__slug">
                      /{profile?.slug || "—"}
                    </span>

                    <StatusBadge status={profile?.status} />
                  </div>
                </>
              )}
            </div>
          </section>

          <section
            className="nx-card vendor-profile__form-card"
            aria-labelledby="vendor-business-name-heading"
          >
            <header className="vendor-profile__card-header">
              <div>
                <h2
                  className="nx-card__title"
                  id="vendor-business-name-heading"
                >
                  Business details
                </h2>
                <p className="nx-card__hint">
                  This is the name customers see across your storefront and
                  order communication.
                </p>
              </div>
            </header>

            {isLoading ? (
              <div className="vendor-profile__form-skeleton" aria-hidden="true">
                <Skeleton variant="text" width="120px" height="11px" />
                <Skeleton variant="rect" height="46px" />
                <Skeleton variant="text" width="65%" height="9px" />
                <Skeleton variant="rect" width="150px" height="44px" />
              </div>
            ) : (
              <form className="vendor-profile__form" onSubmit={handleSubmit} noValidate>
                <div className="nx-field">
                  <label className="nx-label" htmlFor="vendor-business-name">
                    Business name
                  </label>

                  <div className="vendor-profile__input-row">
                    <input
                      id="vendor-business-name"
                      name="businessName"
                      type="text"
                      className="nx-input"
                      value={nameValue}
                      onChange={handleNameChange}
                      placeholder="e.g. Atelier Noor"
                      autoComplete="organization"
                      maxLength={NAME_MAX}
                      aria-invalid={Boolean(fieldError)}
                      aria-describedby="vendor-business-name-help vendor-business-name-error"
                      required
                    />

                    <span className="vendor-profile__counter" aria-hidden="true">
                      {nameValue.length}/{NAME_MAX}
                    </span>
                  </div>

                  <p className="nx-help" id="vendor-business-name-help">
                    Between 2 and {NAME_MAX} characters. Your slug stays the
                    same when the name changes.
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
                  <div className="vendor-profile__alert" role="alert">
                    {formError}
                  </div>
                )}

                <div className="vendor-profile__actions">
                  <button
                    type="submit"
                    className="nx-btn nx-btn--primary"
                    disabled={isSaving || !isDirty}
                  >
                    {isSaving ? (
                      <>
                        <LoaderCircle
                          size={16}
                          className="vendor-profile__spinner"
                        />
                        Saving...
                      </>
                    ) : (
                      "Save changes"
                    )}
                  </button>

                  <span className="vendor-profile__actions-hint">
                    {isDirty
                      ? "Unsaved changes"
                      : "Everything is up to date"}
                  </span>
                </div>
              </form>
            )}
          </section>
        </div>

        <aside className="vendor-profile__side" aria-label="Marketplace terms">
          <section className="nx-card vendor-profile__terms">
            <header className="vendor-profile__card-header">
              <div>
                <h2 className="nx-card__title">Marketplace terms</h2>
                <p className="nx-card__hint">
                  Managed by the NexaMart team. Read-only.
                </p>
              </div>

              <span className="vendor-profile__terms-icon" aria-hidden="true">
                <ShieldCheck size={17} />
              </span>
            </header>

            {isLoading ? (
              <div className="vendor-profile__terms-skeleton" aria-hidden="true">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row}>
                    <Skeleton variant="text" width="40%" height="9px" />
                    <Skeleton variant="text" width="62%" height="12px" />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <dl className="vendor-profile__terms-list">
                  <div>
                    <dt>Status</dt>
                    <dd>
                      <StatusBadge status={profile?.status} size="sm" />
                    </dd>
                  </div>

                  <div>
                    <dt>
                      <BadgePercent size={13} />
                      Commission
                    </dt>
                    <dd>{formatCommission(profile?.commissionRate)}</dd>
                  </div>

                  <div>
                    <dt>
                      <CalendarDays size={13} />
                      Member since
                    </dt>
                    <dd>{formatMemberSince(profile?.createdAt)}</dd>
                  </div>

                  <div>
                    <dt>Storefront slug</dt>
                    <dd className="vendor-profile__slug-row">
                      <code>{profile?.slug || "—"}</code>

                      <button
                        type="button"
                        className="vendor-profile__copy"
                        onClick={handleCopySlug}
                        disabled={!profile?.slug}
                        aria-label="Copy storefront slug"
                      >
                        {copied ? <Check size={14} /> : <Copy size={14} />}
                      </button>
                    </dd>
                  </div>
                </dl>

                {STATUS_NOTES[profile?.status] && (
                  <p className="vendor-profile__status-note">
                    {STATUS_NOTES[profile.status]}
                  </p>
                )}
              </>
            )}
          </section>

          <section className="vendor-profile__payout-note">
            <span className="vendor-profile__payout-icon" aria-hidden="true">
              <ShieldCheck size={16} />
            </span>

            <p>
              Payout account details are encrypted and must be verified by the
              NexaMart team before payouts are issued.{" "}
              <Link to="/vendor/payouts">Manage payout account</Link>
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
};

export default VendorProfilePage;
