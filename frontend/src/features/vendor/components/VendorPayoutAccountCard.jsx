import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LoaderCircle, ShieldCheck } from "lucide-react";

import { StatusBadge } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../services/vendorService";
import { getPayoutMethodLabel } from "../utils/payoutMethods";

const PAYOUT_ACCOUNT_METHODS = Object.freeze([
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "easypaisa", label: "Easypaisa" },
  { value: "jazzcash", label: "JazzCash" },
]);

const INITIAL_FORM = {
  method: "bank_transfer",
  accountTitle: "",
  providerName: "",
  accountNumber: "",
};

const VendorPayoutAccountCard = () => {
  const [account, setAccount] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setLoadError("");

      try {
        const data = await vendorService.getPayoutAccount({
          signal: controller.signal,
        });
        setAccount(data || null);
        if (data) {
          setForm({
            method: data.method || "bank_transfer",
            accountTitle: data.accountTitle || "",
            providerName: data.providerName || "",
            accountNumber: "",
          });
        } else {
          setIsEditing(true);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(
          getApiErrorMessage(error, "Could not load payout account details.")
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    load();

    return () => controller.abort();
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFormError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");

    const trimmedTitle = form.accountTitle.trim();
    const trimmedProvider = form.providerName.trim();
    const trimmedNumber = form.accountNumber.trim();

    if (trimmedTitle.length < 2) {
      setFormError("Account title must contain at least 2 characters.");
      return;
    }

    if (trimmedProvider.length < 2) {
      setFormError("Bank or wallet name must contain at least 2 characters.");
      return;
    }

    if (trimmedNumber.length < 6) {
      setFormError("Enter a valid account number or IBAN (min 6 characters).");
      return;
    }

    setIsSaving(true);

    try {
      const saved = await vendorService.savePayoutAccount({
        method: form.method,
        accountTitle: trimmedTitle,
        providerName: trimmedProvider,
        accountNumber: trimmedNumber,
      });

      setAccount(saved);
      setForm({
        method: saved.method,
        accountTitle: saved.accountTitle,
        providerName: saved.providerName,
        accountNumber: "",
      });
      setIsEditing(false);
      toast.success(
        "Payout account saved. It must be verified before payouts can be issued."
      );
    } catch (error) {
      setFormError(
        getApiErrorMessage(error, "Could not save payout account.")
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="nx-card" style={{ marginBottom: "1.5rem" }}>
      <header className="nx-card__header">
        <div>
          <h2 className="nx-card__title">Payout account</h2>
          <p className="nx-card__hint">
            Where NexaMart transfers your settled earnings. Updating details
            resets verification status.
          </p>
        </div>
        {account ? (
          <StatusBadge
            status={
              account.verificationStatus === "verified" ? "approved" : "pending"
            }
            label={
              account.verificationStatus === "verified"
                ? "Verified"
                : "Unverified"
            }
          />
        ) : (
          <ShieldCheck size={18} aria-hidden="true" />
        )}
      </header>

      {isLoading ? (
        <p className="nx-card__hint">Loading payout account…</p>
      ) : loadError ? (
        <p className="nx-card__hint" role="alert">
          {loadError}
        </p>
      ) : !isEditing && account ? (
        <div>
          <dl
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "0.75rem 1.25rem",
              marginBottom: "1rem",
            }}
          >
            <div>
              <dt className="nx-card__hint">Method</dt>
              <dd>{getPayoutMethodLabel(account.method)}</dd>
            </div>
            <div>
              <dt className="nx-card__hint">Account title</dt>
              <dd>{account.accountTitle}</dd>
            </div>
            <div>
              <dt className="nx-card__hint">Bank / wallet</dt>
              <dd>{account.providerName}</dd>
            </div>
            <div>
              <dt className="nx-card__hint">Account number</dt>
              <dd>{account.maskedAccountNumber}</dd>
            </div>
          </dl>

          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={() => {
              setForm({
                method: account.method || "bank_transfer",
                accountTitle: account.accountTitle || "",
                providerName: account.providerName || "",
                accountNumber: "",
              });
              setIsEditing(true);
            }}
          >
            Update payout account
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "0.875rem",
              marginBottom: "1rem",
            }}
          >
            <label>
              <span className="nx-card__hint">Method</span>
              <select
                name="method"
                value={form.method}
                onChange={handleChange}
                className="nx-input"
                disabled={isSaving}
              >
                {PAYOUT_ACCOUNT_METHODS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="nx-card__hint">Account title</span>
              <input
                type="text"
                name="accountTitle"
                value={form.accountTitle}
                onChange={handleChange}
                className="nx-input"
                placeholder="e.g. Ali Raza Traders"
                disabled={isSaving}
                required
              />
            </label>

            <label>
              <span className="nx-card__hint">Bank or wallet name</span>
              <input
                type="text"
                name="providerName"
                value={form.providerName}
                onChange={handleChange}
                className="nx-input"
                placeholder="e.g. HBL, Easypaisa, JazzCash"
                disabled={isSaving}
                required
              />
            </label>

            <label>
              <span className="nx-card__hint">Account number / IBAN</span>
              <input
                type="text"
                name="accountNumber"
                value={form.accountNumber}
                onChange={handleChange}
                className="nx-input"
                placeholder={
                  account?.maskedAccountNumber
                    ? `Current: ${account.maskedAccountNumber}`
                    : "Enter account number or IBAN"
                }
                disabled={isSaving}
                autoComplete="off"
                required
              />
            </label>
          </div>

          {formError ? (
            <p
              role="alert"
              className="nx-card__hint"
              style={{ marginBottom: "0.75rem" }}
            >
              {formError}
            </p>
          ) : null}

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <button
              type="submit"
              className="nx-btn nx-btn--gold"
              disabled={isSaving}
            >
              {isSaving ? (
                <LoaderCircle size={15} className="vendor-payouts__spin" />
              ) : null}
              Save payout account
            </button>

            {account ? (
              <button
                type="button"
                className="nx-btn nx-btn--ghost"
                onClick={() => {
                  setFormError("");
                  setIsEditing(false);
                }}
                disabled={isSaving}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      )}
    </section>
  );
};

export default VendorPayoutAccountCard;
