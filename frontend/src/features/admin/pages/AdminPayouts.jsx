import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  RefreshCw,
  SearchX,
  ShieldCheck,
  Wallet,
} from "lucide-react";

import {
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  Skeleton,
} from "../../../components/ui";
import { formatCurrency } from "../../../lib/formatCurrency";
import { getPayoutMethodLabel } from "../../vendor/utils/payoutMethods";
import useAdminPayouts from "../hooks/useAdminPayouts";
import { formatVendorDate } from "../utils/vendorAdminUtils";

import "./admin-payouts.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const formatDateInput = (value) => {
  if (!value) return "";

  const parts = String(value).split("-").map(Number);

  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return value;
  }

  const [year, month, day] = parts;

  return formatVendorDate(new Date(year, month - 1, day));
};

const AdminPayouts = () => {
  const {
    payouts,
    pagination,
    isLoading,
    error,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
  } = useAdminPayouts();

  const hasActiveFilters = Boolean(filters.from) || Boolean(filters.to);
  const total = pagination?.total ?? 0;

  const dateSummary = (() => {
    if (filters.from && filters.to) {
      return `${formatDateInput(filters.from)} – ${formatDateInput(filters.to)}`;
    }

    if (filters.from) {
      return `From ${formatDateInput(filters.from)}`;
    }

    if (filters.to) {
      return `Until ${formatDateInput(filters.to)}`;
    }

    return "Newest payouts first";
  })();

  return (
    <div className="nx-page admin-payouts">
      <PageHeader
        eyebrow="Marketplace finance"
        title="Vendor payouts"
        subtitle="Every payout recorded to NexaMart partners, with the method, reference and date for reconciliation."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw
              size={16}
              className={isLoading ? "admin-payouts__spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </button>
        }
      />

      <aside className="admin-payouts__explainer">
        <span className="admin-payouts__explainer-icon" aria-hidden="true">
          <ShieldCheck size={18} />
        </span>

        <div className="admin-payouts__explainer-copy">
          <strong>Recorded by the Super-Admin team</strong>
          <p>
            Each payout is logged from a vendor&apos;s detail page with its
            method, reference and amount. Use the date range to reconcile a
            settlement period.
          </p>
        </div>

        <Link to="/admin/vendors" className="admin-payouts__explainer-link">
          <span>Browse vendors</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </aside>

      <FilterBar
        fromDate={filters.from}
        toDate={filters.to}
        onDateChange={(key, value) => updateFilters({ [key]: value })}
        onClear={clearFilters}
        hasActiveFilters={hasActiveFilters}
      >
        <span className="admin-payouts__filter-note">{dateSummary}</span>
      </FilterBar>

      {error ? (
        <ErrorState
          title="We couldn't load vendor payouts"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section
          className="nx-card admin-payouts__panel"
          aria-label="Vendor payout history"
        >
          <header className="admin-payouts__panel-head">
            <div>
              <h2 className="nx-card__title">Payout history</h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading payouts."
                  : `${formatNumber(total)} ${
                      total === 1 ? "payout" : "payouts"
                    } in this view`}
              </p>
            </div>

            <span className="admin-payouts__panel-icon" aria-hidden="true">
              <Wallet size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="admin-payouts__skeletons" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <div className="admin-payouts__skeleton-row" key={index}>
                  <Skeleton variant="circle" width="38px" height="38px" />
                  <Skeleton variant="rect" width="150px" height="16px" />
                  <Skeleton variant="rect" width="92px" height="24px" />
                  <Skeleton variant="rect" width="118px" height="14px" />
                  <Skeleton variant="rect" width="84px" height="16px" />
                  <Skeleton variant="rect" width="96px" height="14px" />
                  <Skeleton variant="rect" width="130px" height="14px" />
                </div>
              ))}
            </div>
          ) : payouts.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={SearchX}
                title="No payouts match these dates"
                description="Try a wider date range, or clear the filters to see every vendor payout."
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
                title="No payouts recorded yet"
                description="When a Super-Admin records a payout from a vendor's detail page, it will appear here with its method, reference and amount."
                action={
                  <Link to="/admin/vendors" className="nx-btn nx-btn--gold">
                    Browse vendors
                  </Link>
                }
              />
            )
          ) : (
            <div className="nx-table-wrap admin-payouts__table-wrap">
              <table className="nx-table admin-payouts__table">
                <caption className="admin-payouts__sr-only">
                  Payouts across all vendors for the current filters
                </caption>

                <thead>
                  <tr>
                    <th scope="col">Vendor</th>
                    <th scope="col">Method</th>
                    <th scope="col">Reference</th>
                    <th scope="col" className="is-numeric">
                      Amount
                    </th>
                    <th scope="col">Recorded</th>
                    <th scope="col">Note</th>
                  </tr>
                </thead>

                <tbody>
                  {payouts.map((payout) => {
                    const vendorName = payout.vendorName || "Unknown vendor";
                    const vendorInitial = vendorName.charAt(0).toUpperCase();
                    const vendorHref = payout.vendorId
                      ? `/admin/vendors/${payout.vendorId}`
                      : null;
                    const recordedValue =
                      payout.recordedAt || payout.createdAt || undefined;

                    return (
                      <tr key={payout._id}>
                        <td>
                          <div className="admin-payouts__vendor">
                            <span
                              className="admin-payouts__avatar"
                              aria-hidden="true"
                            >
                              {vendorInitial}
                            </span>

                            <div className="admin-payouts__vendor-text">
                              {vendorHref ? (
                                <Link
                                  to={vendorHref}
                                  className="admin-payouts__vendor-name"
                                >
                                  {vendorName}
                                </Link>
                              ) : (
                                <span className="admin-payouts__vendor-name">
                                  {vendorName}
                                </span>
                              )}

                              {payout.vendorSlug && (
                                <span className="admin-payouts__vendor-slug">
                                  {payout.vendorSlug}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className="admin-payouts__method">
                            {getPayoutMethodLabel(payout.method)}
                          </span>
                        </td>

                        <td>
                          <span className="admin-payouts__reference">
                            {payout.externalReference || "—"}
                          </span>
                        </td>

                        <td className="is-numeric">
                          <span className="admin-payouts__amount">
                            {formatCurrency(payout.amount ?? 0)}
                          </span>
                        </td>

                        <td>
                          <time
                            className="admin-payouts__date"
                            dateTime={recordedValue}
                          >
                            {formatVendorDate(recordedValue)}
                          </time>
                        </td>

                        <td>
                          {payout.note ? (
                            <span className="admin-payouts__note">
                              {payout.note}
                            </span>
                          ) : (
                            <span className="admin-payouts__muted">
                              No note
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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

export default AdminPayouts;
