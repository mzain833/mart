import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  BadgeDollarSign,
  BadgePercent,
  Ban,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  Link2,
  Lock,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  Wallet,
  XCircle,
} from "lucide-react";

import {
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  Skeleton,
  StatCard,
  StatusBadge,
} from "../../../components/ui";
import { isSuperAdmin } from "../../../lib/roles";
import useAccount from "../../account/hooks/useAccount";
import useAdminVendor from "../hooks/useAdminVendor";
import useAdminVendorLedger from "../hooks/useAdminVendorLedger";
import RecordPayoutDialog from "../components/RecordPayoutDialog";
import AdminVendorPayoutAccountCard from "../components/AdminVendorPayoutAccountCard";
import VendorCommissionDialog from "../components/VendorCommissionDialog";
import VendorStatusDialog from "../components/VendorStatusDialog";
import {
  formatVendorCommission,
  formatVendorDate,
} from "../utils/vendorAdminUtils";
import {
  LEDGER_TYPE_FILTERS,
  formatLedgerDate,
  formatSignedCurrency,
} from "../../vendor/utils/ledgerUtils";

import "./admin-vendor-details.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const STATUS_DESCRIPTIONS = Object.freeze({
  pending:
    "Awaiting Super-Admin review. The owner is still a customer and cannot access the vendor workspace until the application is approved.",
  approved:
    "Live on NexaMart. The owner has vendor access and can manage products, orders, earnings and payouts.",
  suspended:
    "Vendor workspace and storefront are paused. Existing orders, ledger entries and balances are preserved until reinstatement.",
  rejected:
    "The application was not approved. The owner is back on a customer account and may correct the application and re-apply.",
});

const STATUS_DIALOG_MODES = ["approve", "reject", "suspend", "reinstate"];

const getEntryLabel = (entryType) =>
  entryType === "reversal" ? "Reversal" : "Sale";

const AdminVendorDetails = () => {
  const { vendorId } = useParams();
  const { currentUser } = useAccount();
  const canManage = isSuperAdmin(currentUser);

  const [activeTab, setActiveTab] = useState("overview");
  const [dialog, setDialog] = useState(null);

  const { vendor, isLoading, isRefreshing, error, notFound, refresh } =
    useAdminVendor(vendorId);

  const {
    entries: ledgerEntries,
    balances: ledgerBalances,
    pagination: ledgerPagination,
    isLoading: isLedgerLoading,
    error: ledgerError,
    filters: ledgerFilters,
    updateFilters: updateLedgerFilters,
    clearFilters: clearLedgerFilters,
    setPage: setLedgerPage,
    refresh: refreshLedger,
  } = useAdminVendorLedger(vendorId, {
    enabled: activeTab === "ledger" && Boolean(vendor),
  });

  const refreshAll = () => {
    refresh();
    refreshLedger();
  };

  const closeDialog = () => setDialog(null);

  const balances = ledgerBalances || vendor?.balances || null;

  const handleTabKeyDown = (event, currentTab) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) {
      return;
    }

    event.preventDefault();

    let nextTab = currentTab === "overview" ? "ledger" : "overview";

    if (event.key === "Home") nextTab = "overview";
    if (event.key === "End") nextTab = "ledger";

    setActiveTab(nextTab);

    document.getElementById(`admin-vendor-tab-${nextTab}`)?.focus();
  };

  if (isLoading) {
    return (
      <div className="nx-page admin-vendor-detail">
        <Link to="/admin/vendors" className="admin-vendor-detail__back">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to vendors
        </Link>

        <span
          className="admin-vendor-detail__sr-only"
          role="status"
          aria-live="polite"
        >
          Loading vendor details…
        </span>

        <div className="admin-vendor-detail__skeleton-head" aria-hidden="true">
          <Skeleton variant="text" width="130px" height="11px" />
          <Skeleton variant="title" width="min(340px, 72%)" height="36px" />
          <Skeleton variant="text" width="min(460px, 92%)" height="15px" />

          <div className="admin-vendor-detail__skeleton-meta">
            <Skeleton variant="rect" width="94px" height="26px" />
            <Skeleton variant="rect" width="130px" height="14px" />
            <Skeleton variant="rect" width="150px" height="14px" />
            <Skeleton variant="rect" width="140px" height="14px" />
          </div>

          <Skeleton variant="rect" width="100%" height="66px" />
        </div>

        <section
          className="nx-grid nx-grid--stats admin-vendor-detail__stats"
          aria-label="Vendor balances"
          aria-busy="true"
        >
          <StatCard
            label="Accrued"
            value={0}
            hint="Total net earnings after commission"
            icon={BadgeDollarSign}
            format="currency"
            loading
            index={0}
          />
          <StatCard
            label="Pending"
            value={0}
            hint="Clearing the return window"
            icon={Clock}
            format="currency"
            loading
            index={1}
          />
          <StatCard
            label="Available"
            value={0}
            hint="Ready for the next payout"
            icon={Wallet}
            format="currency"
            loading
            index={2}
          />
          <StatCard
            label="Paid"
            value={0}
            hint="Payouts recorded to date"
            icon={CheckCircle2}
            format="currency"
            loading
            index={3}
          />
        </section>

        <div className="nx-card admin-vendor-detail__loading-card" aria-hidden="true">
          <Skeleton variant="title" width="180px" height="20px" />
          <div className="admin-vendor-detail__loading-grid">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="admin-vendor-detail__loading-cell" key={index}>
                <Skeleton variant="text" width="90px" height="11px" />
                <Skeleton variant="rect" width="150px" height="15px" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="nx-page admin-vendor-detail">
        <Link to="/admin/vendors" className="admin-vendor-detail__back">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to vendors
        </Link>

        <PageHeader
          eyebrow="Vendor profile"
          title="Vendor not found"
          subtitle="We couldn't find a vendor for this link."
        />

        <div className="nx-card admin-vendor-detail__empty-card">
          <EmptyState
            icon={Store}
            title="Vendor not found"
            description="This vendor may have been removed or the link may be incorrect. Return to the directory to choose another vendor."
            action={
              <Link to="/admin/vendors" className="nx-btn nx-btn--gold">
                Back to vendors
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  if (!vendor) {
    return (
      <div className="nx-page admin-vendor-detail">
        <Link to="/admin/vendors" className="admin-vendor-detail__back">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to vendors
        </Link>

        <PageHeader
          eyebrow="Vendor profile"
          title="Vendor details"
          subtitle="Vendor information, balances and ledger."
        />

        <ErrorState
          title="We couldn't load this vendor"
          message={error || "Vendor details are unavailable right now."}
          onRetry={refresh}
        />
      </div>
    );
  }

  const isPending = vendor.status === "pending";
  const hasCommissionOverride =
    vendor.commissionRate !== null &&
    vendor.commissionRate !== undefined;
  const commissionRate = hasCommissionOverride
    ? Number(vendor.commissionRate)
    : 0;
  const safeCommissionRate = Number.isFinite(commissionRate)
    ? Math.min(Math.max(commissionRate, 0), 1)
    : 0;
  const commissionPercentValue = hasCommissionOverride
    ? safeCommissionRate * 100
    : 0;
  const availableBalance = Number(balances?.available) || 0;
  const canRecordPayout = canManage && availableBalance > 0;
  const returnWindowDays = balances?.returnWindowDays ?? 7;
  const ledgerHasActiveFilters =
    ledgerFilters.type !== "all" ||
    Boolean(ledgerFilters.from) ||
    Boolean(ledgerFilters.to);
  const ledgerTotal = ledgerPagination?.total ?? 0;

  return (
    <div className="nx-page admin-vendor-detail">
      <Link to="/admin/vendors" className="admin-vendor-detail__back">
        <ArrowLeft size={15} aria-hidden="true" />
        Back to vendors
      </Link>

      <PageHeader
        eyebrow="Vendor profile"
        title={vendor.businessName}
        subtitle="Review this partner's profile, balances and earnings ledger on NexaMart."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refreshAll}
            disabled={isRefreshing || isLedgerLoading}
          >
            <RefreshCw
              size={16}
              className={isRefreshing ? "admin-vendor-detail__spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </button>
        }
      >
        <div className="admin-vendor-detail__meta">
          <StatusBadge
            status={vendor.status}
            className={isPending ? "admin-vendor-detail__pending" : ""}
          />

          <span className="admin-vendor-detail__meta-item">
            <Link2 size={14} aria-hidden="true" />
            <span className="admin-vendor-detail__mono">
              {vendor.slug || "—"}
            </span>
          </span>

          <span className="admin-vendor-detail__meta-item">
            <CalendarDays size={14} aria-hidden="true" />
            Applied {formatVendorDate(vendor.createdAt)}
          </span>

          <span className="admin-vendor-detail__meta-item">
            <BadgePercent size={14} aria-hidden="true" />
            {formatVendorCommission(vendor.commissionRate)} commission
          </span>
        </div>
      </PageHeader>

      {error && (
        <div className="admin-vendor-detail__alert" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
          <button
            type="button"
            className="nx-btn nx-btn--ghost nx-btn--sm"
            onClick={refreshAll}
          >
            Try again
          </button>
        </div>
      )}

      {canManage ? (
        <section
          className="admin-vendor-detail__controls"
          aria-label="Super-Admin actions"
        >
          <div className="admin-vendor-detail__controls-head">
            <span
              className="admin-vendor-detail__controls-icon"
              aria-hidden="true"
            >
              <ShieldCheck size={18} />
            </span>

            <div>
              <strong>Super-Admin controls</strong>
              <span>
                Status, commission and payout changes are written to the audit
                trail.
              </span>
            </div>
          </div>

          <div className="admin-vendor-detail__actions">
            {vendor.status === "pending" && (
              <>
                <button
                  type="button"
                  className="nx-btn nx-btn--primary"
                  onClick={() => setDialog("approve")}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Approve
                </button>
                <button
                  type="button"
                  className="nx-btn nx-btn--danger"
                  onClick={() => setDialog("reject")}
                >
                  <XCircle size={16} aria-hidden="true" />
                  Reject
                </button>
              </>
            )}

            {vendor.status === "approved" && (
              <button
                type="button"
                className="nx-btn nx-btn--danger"
                onClick={() => setDialog("suspend")}
              >
                <Ban size={16} aria-hidden="true" />
                Suspend
              </button>
            )}

            {vendor.status === "suspended" && (
              <button
                type="button"
                className="nx-btn nx-btn--primary"
                onClick={() => setDialog("reinstate")}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Reinstate
              </button>
            )}

            <button
              type="button"
              className="nx-btn nx-btn--gold"
              onClick={() => setDialog("commission")}
            >
              <BadgePercent size={16} aria-hidden="true" />
              Change commission
            </button>

            <button
              type="button"
              className="nx-btn nx-btn--gold"
              onClick={() => setDialog("payout")}
              disabled={!canRecordPayout}
              title={
                !canRecordPayout
                  ? "No available balance to pay out."
                  : undefined
              }
            >
              <Banknote size={16} aria-hidden="true" />
              Record payout
            </button>
          </div>
        </section>
      ) : (
        <p className="admin-vendor-detail__note">
          <Lock size={15} aria-hidden="true" />
          <span>Only a Super-Admin can change vendor status</span>
        </p>
      )}

      <section
        className="nx-grid nx-grid--stats admin-vendor-detail__stats"
        aria-label="Vendor balances"
      >
        <StatCard
          label="Accrued"
          value={balances?.accrued ?? 0}
          hint="Total net earnings after commission"
          icon={BadgeDollarSign}
          format="currency"
          index={0}
        />
        <StatCard
          label="Pending"
          value={balances?.pending ?? 0}
          hint={`Clears the ${returnWindowDays}-day return window`}
          icon={Clock}
          format="currency"
          index={1}
        />
        <StatCard
          label="Available"
          value={balances?.available ?? 0}
          hint="Ready for the next payout"
          icon={Wallet}
          format="currency"
          index={2}
        />
        <StatCard
          label="Paid"
          value={balances?.paid ?? 0}
          hint="Payouts recorded to date"
          icon={CheckCircle2}
          format="currency"
          index={3}
        />
      </section>

      <div
        className="admin-vendor-detail__tabs"
        role="tablist"
        aria-label="Vendor record sections"
      >
        <button
          id="admin-vendor-tab-overview"
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          aria-controls="admin-vendor-panel-overview"
          tabIndex={activeTab === "overview" ? 0 : -1}
          className={`admin-vendor-detail__tab ${
            activeTab === "overview" ? "is-active" : ""
          }`}
          onClick={() => setActiveTab("overview")}
          onKeyDown={(event) => handleTabKeyDown(event, "overview")}
        >
          <Info size={15} aria-hidden="true" />
          Overview
        </button>

        <button
          id="admin-vendor-tab-ledger"
          type="button"
          role="tab"
          aria-selected={activeTab === "ledger"}
          aria-controls="admin-vendor-panel-ledger"
          tabIndex={activeTab === "ledger" ? 0 : -1}
          className={`admin-vendor-detail__tab ${
            activeTab === "ledger" ? "is-active" : ""
          }`}
          onClick={() => setActiveTab("ledger")}
          onKeyDown={(event) => handleTabKeyDown(event, "ledger")}
        >
          <Receipt size={15} aria-hidden="true" />
          Ledger
        </button>
      </div>

      {activeTab === "overview" ? (
        <div
          id="admin-vendor-panel-overview"
          role="tabpanel"
          aria-labelledby="admin-vendor-tab-overview"
          className="admin-vendor-detail__overview"
        >
          <section className="nx-card admin-vendor-detail__card">
            <header className="nx-card__header">
              <div>
                <h2 className="nx-card__title">Vendor details</h2>
                <p className="nx-card__hint">
                  Core profile and partnership information for this vendor.
                </p>
              </div>

              <span
                className="admin-vendor-detail__card-icon"
                aria-hidden="true"
              >
                <Store size={18} />
              </span>
            </header>

            <dl className="admin-vendor-detail__facts">
              <div className="admin-vendor-detail__fact">
                <dt>Business name</dt>
                <dd>{vendor.businessName}</dd>
              </div>

              <div className="admin-vendor-detail__fact">
                <dt>Status</dt>
                <dd>
                  <StatusBadge
                    status={vendor.status}
                    className={isPending ? "admin-vendor-detail__pending" : ""}
                  />
                </dd>
              </div>

              <div className="admin-vendor-detail__fact">
                <dt>Storefront slug</dt>
                <dd className="admin-vendor-detail__mono">
                  {vendor.slug || "—"}
                </dd>
              </div>

              <div className="admin-vendor-detail__fact">
                <dt>Commission rate</dt>
                <dd>{formatVendorCommission(vendor.commissionRate)}</dd>
              </div>

              <div className="admin-vendor-detail__fact">
                <dt>Applied on</dt>
                <dd>
                  <time dateTime={vendor.createdAt || undefined}>
                    {formatVendorDate(vendor.createdAt)}
                  </time>
                </dd>
              </div>

              <div className="admin-vendor-detail__fact">
                <dt>Last updated</dt>
                <dd>
                  <time dateTime={vendor.updatedAt || undefined}>
                    {formatVendorDate(vendor.updatedAt)}
                  </time>
                </dd>
              </div>

              <div className="admin-vendor-detail__fact admin-vendor-detail__fact--wide">
                <dt>Owner account</dt>
                <dd className="admin-vendor-detail__mono">
                  {vendor.ownerId || "—"}
                </dd>
              </div>

              <div className="admin-vendor-detail__fact admin-vendor-detail__fact--wide">
                <dt>Vendor ID</dt>
                <dd className="admin-vendor-detail__mono">{vendor._id}</dd>
              </div>
            </dl>
          </section>

          <aside className="admin-vendor-detail__side">
            <AdminVendorPayoutAccountCard
              vendorId={vendor._id}
              canManage={canManage}
            />

            <section className="nx-card admin-vendor-detail__card">
              <header className="nx-card__header">
                <div>
                  <h2 className="nx-card__title">Partnership status</h2>
                  <p className="nx-card__hint">
                    What this status means for the vendor.
                  </p>
                </div>
              </header>

              <div
                className={`admin-vendor-detail__status-note admin-vendor-detail__status-note--${vendor.status}`}
              >
                <StatusBadge
                  status={vendor.status}
                  className={isPending ? "admin-vendor-detail__pending" : ""}
                />
                <p>
                  {STATUS_DESCRIPTIONS[vendor.status] ||
                    "Status information is unavailable for this vendor."}
                </p>
              </div>
            </section>

            <section className="nx-card admin-vendor-detail__card">
              <header className="nx-card__header">
                <div>
                  <h2 className="nx-card__title">Commercial terms</h2>
                  <p className="nx-card__hint">
                    Commission applied to future delivered items.
                  </p>
                </div>

                <span
                  className="admin-vendor-detail__card-icon"
                  aria-hidden="true"
                >
                  <BadgePercent size={18} />
                </span>
              </header>

              <div className="admin-vendor-detail__commission">
                <div className="admin-vendor-detail__commission-head">
                  <div>
                    <span>NexaMart commission</span>
                    <strong>
                      {formatVendorCommission(vendor.commissionRate)}
                    </strong>
                  </div>

                  <div>
                    <span>Vendor keeps</span>
                    <strong>
                      {hasCommissionOverride
                        ? formatVendorCommission(
                            1 - safeCommissionRate
                          )
                        : "—"}
                    </strong>
                  </div>
                </div>

                {hasCommissionOverride ? (
                  <div
                    className="admin-vendor-detail__commission-bar"
                    role="img"
                    aria-label={`NexaMart commission ${formatVendorCommission(
                      vendor.commissionRate
                    )}, vendor keeps ${formatVendorCommission(
                      1 - safeCommissionRate
                    )}`}
                  >
                    <span
                      className="admin-vendor-detail__commission-fill"
                      style={{ width: `${commissionPercentValue}%` }}
                    />
                  </div>
                ) : null}

                <p className="admin-vendor-detail__commission-note">
                  {hasCommissionOverride
                    ? "Historical order items keep the commission rate they were placed with, so a change only affects future sales."
                    : "No vendor-specific override. Category rates apply first, then the platform default."}
                </p>
              </div>
            </section>
          </aside>
        </div>
      ) : (
        <div
          id="admin-vendor-panel-ledger"
          role="tabpanel"
          aria-labelledby="admin-vendor-tab-ledger"
          className="admin-vendor-detail__ledger"
        >
          <FilterBar
            selects={[
              {
                key: "type",
                label: "Entry type",
                value: ledgerFilters.type,
                options: LEDGER_TYPE_FILTERS,
              },
            ]}
            onSelectChange={(key, value) =>
              updateLedgerFilters({ [key]: value })
            }
            fromDate={ledgerFilters.from}
            toDate={ledgerFilters.to}
            onDateChange={(key, value) =>
              updateLedgerFilters({ [key]: value })
            }
            onClear={clearLedgerFilters}
            hasActiveFilters={ledgerHasActiveFilters}
          />

          {ledgerError ? (
            <ErrorState
              title="We couldn't load this vendor's ledger"
              message={ledgerError}
              onRetry={refreshLedger}
            />
          ) : (
            <section
              className="nx-card admin-vendor-detail__ledger-panel"
              aria-label="Vendor earnings ledger"
            >
              <header className="admin-vendor-detail__ledger-head">
                <div>
                  <h2 className="nx-card__title">Earnings ledger</h2>
                  <p className="nx-card__hint" aria-live="polite">
                    {isLedgerLoading
                      ? "Loading ledger entries…"
                      : `${formatNumber(ledgerTotal)} ${
                          ledgerTotal === 1 ? "entry" : "entries"
                        } in this view`}
                  </p>
                </div>

                <span
                  className="admin-vendor-detail__card-icon"
                  aria-hidden="true"
                >
                  <Receipt size={18} />
                </span>
              </header>

              {isLedgerLoading ? (
                <div
                  className="admin-vendor-detail__skeletons"
                  aria-hidden="true"
                >
                  {Array.from({ length: 5 }, (_, index) => (
                    <div
                      className="admin-vendor-detail__skeleton-row"
                      key={index}
                    >
                      <Skeleton variant="rect" width="110px" height="16px" />
                      <Skeleton variant="rect" width="70px" height="22px" />
                      <Skeleton variant="rect" width="86px" height="16px" />
                      <Skeleton variant="rect" width="72px" height="16px" />
                      <Skeleton variant="rect" width="92px" height="16px" />
                      <Skeleton variant="rect" width="100px" height="16px" />
                    </div>
                  ))}
                </div>
              ) : ledgerEntries.length === 0 ? (
                ledgerHasActiveFilters ? (
                  <EmptyState
                    icon={Receipt}
                    title="No ledger entries match these filters"
                    description="Try a different entry type or date range, or clear the filters to see this vendor's full ledger."
                    action={
                      <button
                        type="button"
                        className="nx-btn nx-btn--ghost"
                        onClick={clearLedgerFilters}
                      >
                        Clear filters
                      </button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={Receipt}
                    title="No ledger entries yet"
                    description="Delivered order items for this vendor will appear here with commission, net earnings and the date they become available."
                  />
                )
              ) : (
                <div className="nx-table-wrap admin-vendor-detail__table-wrap">
                  <table className="nx-table admin-vendor-detail__table">
                    <caption className="admin-vendor-detail__sr-only">
                      Earnings ledger for {vendor.businessName}
                    </caption>

                    <thead>
                      <tr>
                        <th scope="col">Order</th>
                        <th scope="col">Type</th>
                        <th scope="col" className="is-numeric">
                          Gross
                        </th>
                        <th scope="col" className="is-numeric">
                          Commission
                        </th>
                        <th scope="col" className="is-numeric">
                          Net
                        </th>
                        <th
                          scope="col"
                          title={`The date this entry can be included in a payout after the ${returnWindowDays}-day return window.`}
                        >
                          Available on
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {ledgerEntries.map((entry) => (
                        <tr key={entry._id}>
                          <td>
                            {entry.orderId ? (
                              <Link
                                to={`/admin/orders/${entry.orderId}`}
                                className="admin-vendor-detail__order-link"
                              >
                                {entry.orderNumber || "View order"}
                              </Link>
                            ) : (
                              <span className="admin-vendor-detail__muted">
                                {entry.orderNumber || "—"}
                              </span>
                            )}
                          </td>

                          <td>
                            <span title={entry.description || undefined}>
                              <StatusBadge
                                status={entry.entryType}
                                label={getEntryLabel(entry.entryType)}
                                size="sm"
                              />
                            </span>
                          </td>

                          <td className="is-numeric">
                            <span
                              className={`admin-vendor-detail__amount ${
                                Number(entry.gross) < 0 ? "is-negative" : ""
                              }`}
                            >
                              {formatSignedCurrency(entry.gross)}
                            </span>
                          </td>

                          <td className="is-numeric">
                            <span
                              className={`admin-vendor-detail__amount ${
                                Number(entry.commission) < 0
                                  ? "is-negative"
                                  : ""
                              }`}
                            >
                              {formatSignedCurrency(entry.commission)}
                            </span>
                          </td>

                          <td className="is-numeric">
                            <span
                              className={`admin-vendor-detail__net ${
                                Number(entry.net) < 0 ? "is-negative" : ""
                              }`}
                            >
                              {formatSignedCurrency(entry.net)}
                            </span>
                          </td>

                          <td>
                            <time
                              className="admin-vendor-detail__available"
                              dateTime={entry.availableAt || undefined}
                            >
                              {formatLedgerDate(entry.availableAt)}
                            </time>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {!isLedgerLoading && ledgerEntries.length > 0 && (
                <Pagination
                  pagination={ledgerPagination}
                  onChange={setLedgerPage}
                />
              )}
            </section>
          )}
        </div>
      )}

      {canManage && vendor && dialog === "commission" && (
        <VendorCommissionDialog
          isOpen
          vendor={vendor}
          onClose={closeDialog}
          onUpdated={refreshAll}
        />
      )}

      {canManage && vendor && dialog === "payout" && (
        <RecordPayoutDialog
          isOpen
          vendor={vendor}
          onClose={closeDialog}
          onUpdated={refreshAll}
        />
      )}

      {canManage &&
        vendor &&
        STATUS_DIALOG_MODES.includes(dialog) && (
          <VendorStatusDialog
            isOpen
            mode={dialog}
            vendor={vendor}
            onClose={closeDialog}
            onUpdated={refreshAll}
          />
        )}
    </div>
  );
};

export default AdminVendorDetails;
