import { Link } from "react-router-dom";
import {
  BadgeDollarSign,
  CheckCircle2,
  Clock,
  Info,
  Receipt,
  RefreshCw,
  Store,
  Wallet,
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
import { formatCurrency } from "../../../lib/formatCurrency";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import useVendorEarnings from "../hooks/useVendorEarnings";
import { LEDGER_TYPE_FILTERS } from "../hooks/useVendorEarnings";

import "./vendor-earnings.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const formatSignedCurrency = (value) => {
  const numeric = Number(value) || 0;

  return numeric < 0
    ? `-${formatCurrency(Math.abs(numeric))}`
    : formatCurrency(numeric);
};

const formatAvailableOn = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : formatOrderDate(date);
};

const getEntryLabel = (entryType) =>
  entryType === "reversal" ? "Reversal" : "Sale";

const VendorEarnings = () => {
  const {
    entries,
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
  } = useVendorEarnings();

  const hasActiveFilters =
    filters.type !== "all" || Boolean(filters.from) || Boolean(filters.to);

  if (notEnabled) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Vendor studio"
          title="Earnings"
          subtitle="Track every sale, reversal and balance in your ledger."
        />

        <div className="vendor-earnings__notice">
          <span className="vendor-earnings__notice-icon" aria-hidden="true">
            <Store size={22} />
          </span>

          <div>
            <h2>Vendor self-service is not enabled yet</h2>
            <p>
              The marketplace team has not switched on the vendor workspace for
              this environment, so your ledger and balances cannot be loaded
              right now. Nothing has changed on your account.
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

  const returnWindowDays = balances?.returnWindowDays ?? 7;
  const total = pagination?.total ?? 0;

  return (
    <div className="nx-page vendor-earnings">
      <PageHeader
        eyebrow="Vendor studio"
        title="Earnings"
        subtitle="Track every sale, reversal and balance in your ledger."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw
              size={16}
              className={isLoading ? "vendor-earnings__spin" : ""}
            />
            Refresh
          </button>
        }
      />

      <section
        className="nx-grid nx-grid--stats vendor-earnings__stats"
        aria-label="Earnings balances"
      >
        <StatCard
          label="Accrued"
          value={balances?.accrued ?? 0}
          hint="Total net earnings after commission"
          icon={BadgeDollarSign}
          format="currency"
          loading={isLoading}
          index={0}
        />
        <StatCard
          label="Pending"
          value={balances?.pending ?? 0}
          hint={`Clears the ${returnWindowDays}-day return window`}
          icon={Clock}
          format="currency"
          loading={isLoading}
          index={1}
        />
        <StatCard
          label="Available"
          value={balances?.available ?? 0}
          hint="Ready for the next NexaMart payout"
          icon={Wallet}
          format="currency"
          loading={isLoading}
          index={2}
        />
        <StatCard
          label="Paid"
          value={balances?.paid ?? 0}
          hint="Payouts recorded to date"
          icon={CheckCircle2}
          format="currency"
          loading={isLoading}
          index={3}
        />
      </section>

      <p className="vendor-earnings__explainer">
        <Info size={16} aria-hidden="true" />
        <span>
          Sales start as Pending and become Available once the{" "}
          {returnWindowDays}-day return window passes.{" "}
          <strong>Available on</strong> is the date each entry can be included
          in a payout.
        </span>
      </p>

      <FilterBar
        selects={[
          {
            key: "type",
            label: "Entry type",
            value: filters.type,
            options: LEDGER_TYPE_FILTERS,
          },
        ]}
        onSelectChange={(key, value) => updateFilters({ [key]: value })}
        fromDate={filters.from}
        toDate={filters.to}
        onDateChange={(key, value) => updateFilters({ [key]: value })}
        onClear={clearFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {error ? (
        <ErrorState
          title="We couldn't load your ledger"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section
          className="nx-card vendor-earnings__panel"
          aria-label="Earnings ledger"
        >
          <header className="vendor-earnings__panel-head">
            <div>
              <h2 className="nx-card__title">Ledger</h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading ledger entries…"
                  : `${formatNumber(total)} ${
                      total === 1 ? "entry" : "entries"
                    } in this view`}
              </p>
            </div>

            <span className="vendor-earnings__panel-icon" aria-hidden="true">
              <Receipt size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="vendor-earnings__skeletons" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <div className="vendor-earnings__skeleton-row" key={index}>
                  <Skeleton variant="rect" width="110px" height="16px" />
                  <Skeleton variant="rect" width="70px" height="22px" />
                  <Skeleton variant="rect" width="86px" height="16px" />
                  <Skeleton variant="rect" width="72px" height="16px" />
                  <Skeleton variant="rect" width="92px" height="16px" />
                  <Skeleton variant="rect" width="100px" height="16px" />
                </div>
              ))}
            </div>
          ) : entries.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={Receipt}
                title="No ledger entries match these filters"
                description="Try a different entry type or date range, or clear the filters to see your full ledger."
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
                icon={Receipt}
                title="No ledger entries yet"
                description="When an order item is delivered, its earnings appear here with the commission and the date they become available."
                action={
                  <Link to="/vendor/orders" className="nx-btn nx-btn--gold">
                    View orders
                  </Link>
                }
              />
            )
          ) : (
            <div className="nx-table-wrap vendor-earnings__table-wrap">
              <table className="nx-table vendor-earnings__table">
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
                  {entries.map((entry) => (
                    <tr key={entry._id}>
                      <td>
                        {entry.orderId ? (
                          <Link
                            to={`/vendor/orders/${entry.orderId}`}
                            className="vendor-earnings__order-link"
                          >
                            {entry.orderNumber || "View order"}
                          </Link>
                        ) : (
                          <span className="vendor-earnings__muted">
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
                          className={`vendor-earnings__amount ${
                            Number(entry.gross) < 0 ? "is-negative" : ""
                          }`}
                        >
                          {formatSignedCurrency(entry.gross)}
                        </span>
                      </td>

                      <td className="is-numeric">
                        <span
                          className={`vendor-earnings__amount ${
                            Number(entry.commission) < 0 ? "is-negative" : ""
                          }`}
                        >
                          {formatSignedCurrency(entry.commission)}
                        </span>
                      </td>

                      <td className="is-numeric">
                        <span
                          className={`vendor-earnings__net ${
                            Number(entry.net) < 0 ? "is-negative" : ""
                          }`}
                        >
                          {formatSignedCurrency(entry.net)}
                        </span>
                      </td>

                      <td>
                        <time
                          className="vendor-earnings__available"
                          dateTime={entry.availableAt || undefined}
                        >
                          {formatAvailableOn(entry.availableAt)}
                        </time>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!isLoading && entries.length > 0 && (
            <Pagination pagination={pagination} onChange={setPage} />
          )}
        </section>
      )}
    </div>
  );
};

export default VendorEarnings;
