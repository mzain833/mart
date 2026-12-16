import { Link } from "react-router-dom";
import { RefreshCw, Store, Wallet } from "lucide-react";

import {
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  Skeleton,
} from "../../../components/ui";
import { formatCurrency } from "../../../lib/formatCurrency";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import useVendorPayouts from "../hooks/useVendorPayouts";

import "./vendor-payouts.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const METHOD_LABELS = Object.freeze({
  bank_transfer: "Bank transfer",
  easypaisa: "Easypaisa",
  jazzcash: "JazzCash",
  cash: "Cash",
  other: "Other",
});

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const formatMethod = (method) => {
  if (!method) return "—";

  return (
    METHOD_LABELS[method] ||
    String(method)
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (character) => character.toUpperCase())
  );
};

const formatPayoutDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : formatOrderDate(date);
};

const VendorPayouts = () => {
  const {
    payouts,
    balances,
    pagination,
    isLoading,
    error,
    notEnabled,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
  } = useVendorPayouts();

  const hasActiveFilters = Boolean(filters.from) || Boolean(filters.to);

  if (notEnabled) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Vendor studio"
          title="Payouts"
          subtitle="Payouts recorded by the NexaMart team against your available earnings."
        />

        <div className="vendor-payouts__notice">
          <span className="vendor-payouts__notice-icon" aria-hidden="true">
            <Store size={22} />
          </span>

          <div>
            <h2>Vendor self-service is not enabled yet</h2>
            <p>
              The marketplace team has not switched on the vendor workspace for
              this environment, so your payouts cannot be loaded right now.
              Nothing has changed on your account.
            </p>

            <button
              type="button"
              className="nx-btn nx-btn--gold"
              onClick={refresh}
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const total = pagination?.total ?? 0;

  return (
    <div className="nx-page vendor-payouts">
      <PageHeader
        eyebrow="Vendor studio"
        title="Payouts"
        subtitle="Payouts recorded by the NexaMart team against your available earnings."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw
              size={16}
              className={isLoading ? "vendor-payouts__spin" : ""}
            />
            Refresh
          </button>
        }
      />

      <p className="vendor-payouts__explainer">
        <Wallet size={16} aria-hidden="true" />
        <span>
          Payouts are recorded by the NexaMart team once your available
          earnings are transferred. Each payout shows the method, reference and
          amount sent.
        </span>
      </p>

      <FilterBar
        fromDate={filters.from}
        toDate={filters.to}
        onDateChange={(key, value) => updateFilters({ [key]: value })}
        onClear={clearFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {error ? (
        <ErrorState
          title="We couldn't load your payouts"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section
          className="nx-card vendor-payouts__panel"
          aria-label="Payout history"
        >
          <header className="vendor-payouts__panel-head">
            <div>
              <h2 className="nx-card__title">Payout history</h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading payouts…"
                  : `${formatNumber(total)} ${
                      total === 1 ? "payout" : "payouts"
                    } in this view${
                      balances ? ` · ${formatCurrency(balances.paid)} paid to date` : ""
                    }`}
              </p>
            </div>

            <span className="vendor-payouts__panel-icon" aria-hidden="true">
              <Wallet size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="vendor-payouts__skeletons" aria-hidden="true">
              {Array.from({ length: 4 }, (_, index) => (
                <div className="vendor-payouts__skeleton-row" key={index}>
                  <Skeleton variant="rect" width="112px" height="24px" />
                  <Skeleton variant="rect" width="140px" height="16px" />
                  <Skeleton variant="rect" width="92px" height="16px" />
                  <Skeleton variant="rect" width="100px" height="16px" />
                  <Skeleton variant="rect" width="130px" height="16px" />
                </div>
              ))}
            </div>
          ) : payouts.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={Wallet}
                title="No payouts match these dates"
                description="Try a wider date range, or clear the filters to see your full payout history."
                action={
                  <button
                    type="button"
                    className="nx-btn nx-btn--ghost"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={Wallet}
                title="No payouts yet"
                description="Payouts are recorded by the NexaMart team once your available earnings are transferred. They will appear here with the method, reference and amount."
                action={
                  <Link to="/vendor/earnings" className="nx-btn nx-btn--gold">
                    View earnings
                  </Link>
                }
              />
            )
          ) : (
            <div className="nx-table-wrap vendor-payouts__table-wrap">
              <table className="nx-table vendor-payouts__table">
                <thead>
                  <tr>
                    <th scope="col">Method</th>
                    <th scope="col">Reference</th>
                    <th scope="col" className="is-numeric">
                      Amount
                    </th>
                    <th scope="col">Date</th>
                    <th scope="col">Note</th>
                  </tr>
                </thead>

                <tbody>
                  {payouts.map((payout) => (
                    <tr key={payout._id}>
                      <td>
                        <span className="vendor-payouts__method">
                          {formatMethod(payout.method)}
                        </span>
                      </td>

                      <td>
                        <span className="vendor-payouts__reference">
                          {payout.externalReference || "—"}
                        </span>
                      </td>

                      <td className="is-numeric">
                        <span className="vendor-payouts__amount">
                          {formatCurrency(payout.amount ?? 0)}
                        </span>
                      </td>

                      <td>
                        <time
                          className="vendor-payouts__date"
                          dateTime={
                            payout.recordedAt || payout.createdAt || undefined
                          }
                        >
                          {formatPayoutDate(
                            payout.recordedAt || payout.createdAt
                          )}
                        </time>
                      </td>

                      <td>
                        {payout.note ? (
                          <span className="vendor-payouts__note">
                            {payout.note}
                          </span>
                        ) : (
                          <span className="vendor-payouts__muted">
                            No note
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!isLoading && payouts.length > 0 && (
            <Pagination pagination={pagination} onChange={setPage} />
          )}
        </section>
      )}
    </div>
  );
};

export default VendorPayouts;
