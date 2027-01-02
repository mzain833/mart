import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";

import { StatusBadge } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";
import { getPayoutMethodLabel } from "../../vendor/utils/payoutMethods";

const AdminVendorPayoutAccountCard = ({ vendorId, canManage }) => {
  const [account, setAccount] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [revealedNumber, setRevealedNumber] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!vendorId) return undefined;

    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setError("");
      setRevealedNumber("");

      try {
        const data = await vendorService.getAdminVendorPayoutAccount(vendorId, {
          signal: controller.signal,
        });
        setAccount(data || null);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          getApiErrorMessage(err, "Could not load vendor payout account.")
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    load();

    return () => controller.abort();
  }, [vendorId]);

  const handleToggleReveal = async () => {
    if (revealedNumber) {
      setRevealedNumber("");
      return;
    }

    setIsBusy(true);
    try {
      const data = await vendorService.revealAdminVendorPayoutAccount(vendorId, {
        reason: "Viewed from admin vendor details page",
      });
      setRevealedNumber(data.accountNumber || "");
      toast.success("Full account number revealed. This action was audited.");
    } catch (err) {
      toast.error(
        getApiErrorMessage(err, "Could not reveal payout account details.")
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerification = async (nextStatus) => {
    setIsBusy(true);
    try {
      const updated = await vendorService.verifyAdminVendorPayoutAccount(
        vendorId,
        { status: nextStatus }
      );
      setAccount(updated);
      toast.success(
        `Payout account marked as ${updated.verificationStatus}.`
      );
    } catch (err) {
      toast.error(
        getApiErrorMessage(err, "Could not update verification status.")
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="nx-card admin-vendor-detail__card">
      <header className="nx-card__header">
        <div>
          <h2 className="nx-card__title">Payout account</h2>
          <p className="nx-card__hint">
            Encrypted at rest. Payouts require a verified account.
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
          <span className="admin-vendor-detail__card-icon" aria-hidden="true">
            <ShieldCheck size={18} />
          </span>
        )}
      </header>

      {isLoading ? (
        <p className="nx-card__hint">Loading payout account…</p>
      ) : error ? (
        <p className="nx-card__hint" role="alert">
          {error}
        </p>
      ) : !account ? (
        <p className="nx-card__hint">
          This vendor has not added a payout account yet.
        </p>
      ) : (
        <div>
          <dl className="admin-vendor-detail__facts">
            <div className="admin-vendor-detail__fact">
              <dt>Method</dt>
              <dd>{getPayoutMethodLabel(account.method)}</dd>
            </div>
            <div className="admin-vendor-detail__fact">
              <dt>Account title</dt>
              <dd>{account.accountTitle}</dd>
            </div>
            <div className="admin-vendor-detail__fact">
              <dt>Bank / wallet</dt>
              <dd>{account.providerName}</dd>
            </div>
            <div className="admin-vendor-detail__fact">
              <dt>Account number</dt>
              <dd className="admin-vendor-detail__mono">
                {revealedNumber || account.maskedAccountNumber}
              </dd>
            </div>
          </dl>

          {canManage ? (
            <div
              style={{
                display: "flex",
                gap: "0.5rem",
                flexWrap: "wrap",
                marginTop: "1rem",
              }}
            >
              <button
                type="button"
                className="nx-btn nx-btn--ghost"
                onClick={handleToggleReveal}
                disabled={isBusy}
              >
                {revealedNumber ? <EyeOff size={15} /> : <Eye size={15} />}
                {revealedNumber ? "Hide number" : "Reveal full number"}
              </button>

              {account.verificationStatus === "verified" ? (
                <button
                  type="button"
                  className="nx-btn nx-btn--ghost"
                  onClick={() => handleVerification("unverified")}
                  disabled={isBusy}
                >
                  Mark unverified
                </button>
              ) : (
                <button
                  type="button"
                  className="nx-btn nx-btn--gold"
                  onClick={() => handleVerification("verified")}
                  disabled={isBusy}
                >
                  Verify account
                </button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
};

export default AdminVendorPayoutAccountCard;
