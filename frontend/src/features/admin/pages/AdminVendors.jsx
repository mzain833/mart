import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  RefreshCw,
  SearchX,
  Store,
} from "lucide-react";

import {
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import useAdminVendors, {
  VENDOR_STATUS_TABS,
} from "../hooks/useAdminVendors";
import {
  formatVendorCommission,
  formatVendorDate,
} from "../utils/vendorAdminUtils";

import "./admin-vendors.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const STATUS_LABELS = Object.freeze({
  all: "All statuses",
  pending: "Pending",
  approved: "Approved",
  suspended: "Suspended",
  rejected: "Rejected",
});

const AdminVendors = () => {
  const {
    vendors,
    pagination,
    isLoading,
    error,
    counts,
    filters,
    updateFilters,
    setStatus,
    clearFilters,
    setPage,
    refresh,
  } = useAdminVendors();

  const hasActiveFilters =
    filters.status !== "all" || Boolean(filters.search);

  const total = pagination?.total ?? 0;
  const pendingCount = counts?.pending ?? null;
  const hasCounts =
    counts && Object.values(counts).some((count) => count !== null);

  const handleTabKeyDown = (event, index) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) {
      return;
    }

    event.preventDefault();

    let nextIndex = index;

    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % VENDOR_STATUS_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + VENDOR_STATUS_TABS.length) % VENDOR_STATUS_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = VENDOR_STATUS_TABS.length - 1;
    }

    const nextTab = VENDOR_STATUS_TABS[nextIndex];

    setStatus(nextTab.value);

    const tabElement = document.getElementById(
      `admin-vendors-tab-${nextTab.value}`
    );

    tabElement?.focus();
  };

  return (
    <div className="nx-page admin-vendors">
      <PageHeader
        eyebrow="Marketplace administration"
        title="Vendors"
        subtitle="Review applications, monitor partners and manage vendor access across NexaMart."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw
              size={16}
              className={isLoading ? "admin-vendors__spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </button>
        }
      />

      <div
        className="admin-vendors__tabs"
        role="tablist"
        aria-label="Filter vendors by status"
      >
        {VENDOR_STATUS_TABS.map((tab, index) => {
          const isActive = filters.status === tab.value;
          const count = counts?.[tab.value];
          const showAttention =
            tab.value === "pending" &&
            typeof count === "number" &&
            count > 0;

          return (
            <button
              key={tab.value}
              id={`admin-vendors-tab-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="admin-vendors-panel"
              tabIndex={isActive ? 0 : -1}
              className={`admin-vendors__tab ${
                isActive ? "is-active" : ""
              }`}
              onClick={() => setStatus(tab.value)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <span className="admin-vendors__tab-label">{tab.label}</span>

              {showAttention && (
                <span
                  className="admin-vendors__tab-dot"
                  aria-hidden="true"
                />
              )}

              {hasCounts && (
                <span
                  className={`admin-vendors__tab-count ${
                    showAttention ? "is-attention" : ""
                  }`}
                >
                  {typeof count === "number" ? formatNumber(count) : "—"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <FilterBar
        searchValue={filters.search}
        onSearchChange={(value) => updateFilters({ search: value.trim() })}
        searchPlaceholder="Search by business name or slug"
        searchLabel="Search vendors"
        onClear={clearFilters}
        hasActiveFilters={hasActiveFilters}
      >
        <span className="admin-vendors__filter-note">
          {filters.status === "all"
            ? "Showing every status"
            : `Status: ${STATUS_LABELS[filters.status] || filters.status}`}
        </span>
      </FilterBar>

      {error ? (
        <ErrorState
          title="We couldn't load vendors"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section
          id="admin-vendors-panel"
          className="nx-card admin-vendors__panel"
          role="tabpanel"
          aria-labelledby={`admin-vendors-tab-${filters.status}`}
          aria-label="Vendor directory"
        >
          <header className="admin-vendors__panel-head">
            <div>
              <h2 className="nx-card__title">Vendor directory</h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading vendors…"
                  : `${formatNumber(total)} ${
                      total === 1 ? "vendor" : "vendors"
                    } in this view${
                      typeof pendingCount === "number" && pendingCount > 0
                        ? ` · ${formatNumber(pendingCount)} awaiting review`
                        : ""
                    }`}
              </p>
            </div>

            <span className="admin-vendors__panel-icon" aria-hidden="true">
              <Store size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="admin-vendors__skeletons" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div className="admin-vendors__skeleton-row" key={index}>
                  <Skeleton variant="circle" width="38px" height="38px" />
                  <Skeleton variant="rect" width="180px" height="16px" />
                  <Skeleton variant="rect" width="110px" height="14px" />
                  <Skeleton variant="rect" width="84px" height="24px" />
                  <Skeleton variant="rect" width="54px" height="16px" />
                  <Skeleton variant="rect" width="90px" height="14px" />
                </div>
              ))}
            </div>
          ) : vendors.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={SearchX}
                title="No vendors match these filters"
                description="Try a different status or search term, or clear the filters to see every vendor."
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
                icon={Store}
                title="No vendors yet"
                description="When sellers apply to join NexaMart they will appear here for review."
              />
            )
          ) : (
            <div className="nx-table-wrap admin-vendors__table-wrap">
              <table className="nx-table admin-vendors__table">
                <caption className="admin-vendors__sr-only">
                  Vendors matching the current filters
                </caption>

                <thead>
                  <tr>
                    <th scope="col">Business name</th>
                    <th scope="col">Slug</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="is-numeric">
                      Commission
                    </th>
                    <th scope="col">Applied</th>
                    <th scope="col" className="admin-vendors__actions-head">
                      <span className="admin-vendors__sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {vendors.map((vendor) => {
                    const initial = (vendor.businessName || "V")
                      .charAt(0)
                      .toUpperCase();
                    const isPending = vendor.status === "pending";

                    return (
                      <tr
                        key={vendor._id}
                        className={
                          isPending ? "admin-vendors__row--pending" : undefined
                        }
                      >
                        <td>
                          <div className="admin-vendors__identity">
                            <span
                              className={`admin-vendors__avatar ${
                                isPending ? "is-pending" : ""
                              }`}
                              aria-hidden="true"
                            >
                              {initial}
                            </span>

                            <Link
                              to={`/admin/vendors/${vendor._id}`}
                              className="admin-vendors__name"
                            >
                              {vendor.businessName}
                            </Link>
                          </div>
                        </td>

                        <td>
                          <span className="admin-vendors__slug">
                            {vendor.slug || "—"}
                          </span>
                        </td>

                        <td>
                          <StatusBadge
                            status={vendor.status}
                            className={
                              isPending ? "admin-vendors__pending" : ""
                            }
                          />
                        </td>

                        <td className="is-numeric">
                          <span className="admin-vendors__commission">
                            {formatVendorCommission(vendor.commissionRate)}
                          </span>
                        </td>

                        <td>
                          <time
                            className="admin-vendors__date"
                            dateTime={vendor.createdAt || undefined}
                          >
                            {formatVendorDate(vendor.createdAt)}
                          </time>
                        </td>

                        <td className="admin-vendors__actions-cell">
                          <Link
                            to={`/admin/vendors/${vendor._id}`}
                            className="admin-vendors__view"
                            aria-label={`${
                              isPending ? "Review" : "View"
                            } ${vendor.businessName}`}
                          >
                            <span>{isPending ? "Review" : "View"}</span>
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!isLoading && vendors.length > 0 && (
            <Pagination pagination={pagination} onChange={setPage} />
          )}
        </section>
      )}
    </div>
  );
};

export default AdminVendors;
