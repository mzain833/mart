import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BadgeDollarSign,
  ChartNoAxesColumn,
  Cog,
  PackageCheck,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from "lucide-react";

import {
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
  StatusBadge,
} from "../../../components/ui";
import { formatCurrency } from "../../../lib/formatCurrency";
import useVendor from "../hooks/useVendor";
import useVendorDashboard, { DASHBOARD_RANGES } from "../hooks/useVendorDashboard";

import "./vendor-dashboard.css";

const COUNT_FORMATTER = new Intl.NumberFormat("en-PK");
const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const STATUS_ORDER = [
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

const STATUS_META = {
  placed: { label: "Order placed", tone: "gold" },
  confirmed: { label: "Confirmed", tone: "gold" },
  processing: { label: "Processing", tone: "gold" },
  shipped: { label: "Shipped", tone: "navy" },
  delivered: { label: "Delivered", tone: "navy" },
  cancelled: { label: "Cancelled", tone: "danger" },
};

const formatCount = (value) => COUNT_FORMATTER.format(Number(value) || 0);

const formatDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : DATE_FORMATTER.format(date);
};

const buildStatusRows = (statusBreakdown = []) => {
  const rows = statusBreakdown
    .filter((entry) => entry?.status)
    .map((entry) => ({
      status: entry.status,
      label: STATUS_META[entry.status]?.label || entry.status,
      tone: STATUS_META[entry.status]?.tone || "navy",
      count: Number(entry.count) || 0,
      quantity: Number(entry.quantity) || 0,
      value: Number(entry.value) || 0,
    }))
    .sort((first, second) => {
      const firstIndex = STATUS_ORDER.indexOf(first.status);
      const secondIndex = STATUS_ORDER.indexOf(second.status);

      return (
        (firstIndex === -1 ? STATUS_ORDER.length : firstIndex) -
        (secondIndex === -1 ? STATUS_ORDER.length : secondIndex)
      );
    });

  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const max = rows.reduce((peak, row) => Math.max(peak, row.count), 0) || 1;

  return { rows, total, max };
};

const VendorDashboard = () => {
  const { currentUser } = useVendor();
  const [range, setRange] = useState("30d");

  const {
    stats,
    balances,
    orders,
    isLoading,
    error,
    notEnabled,
    warnings,
    refetch,
  } = useVendorDashboard(range);

  const firstName = (currentUser?.fullName || "").trim().split(" ")[0];
  const rangePhrase =
    {
      "7d": "the last 7 days",
      "30d": "the last 30 days",
      all: "all time",
    }[range] || "the last 30 days";

  const totals = stats?.totals;
  const { rows: statusRows, total: statusTotal, max: statusMax } =
    buildStatusRows(stats?.statusBreakdown);

  const rangeSelector = (
    <div
      className="vendor-dashboard__range"
      role="group"
      aria-label="Select reporting range"
    >
      {DASHBOARD_RANGES.map((option) => {
        const isActive = option.value === range;

        return (
          <button
            key={option.value}
            type="button"
            className={`vendor-dashboard__range-option ${
              isActive ? "is-active" : ""
            }`}
            onClick={() => setRange(option.value)}
            aria-pressed={isActive}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );

  if (notEnabled) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Vendor studio"
          title="Dashboard"
          subtitle="Your storefront workspace is almost ready."
        />

        <div className="vendor-dashboard__notice">
          <span className="vendor-dashboard__notice-icon">
            <Cog size={22} />
          </span>

          <div>
            <h2>Vendor self-service is not enabled yet</h2>
            <p>
              The marketplace team has not switched on the vendor workspace for
              this environment. Your account and application are unaffected —
              please try again once the workspace is live.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="nx-page vendor-dashboard">
      <PageHeader
        eyebrow="Vendor studio"
        title={firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        subtitle={`Your storefront at a glance — ${rangePhrase}.`}
        actions={rangeSelector}
      />

      {error ? (
        <ErrorState
          title="We couldn't load your dashboard"
          message={error}
          onRetry={refetch}
        />
      ) : (
        <>
          <section
            className="vendor-dashboard__balance"
            aria-label="Payout balance"
          >
            <div className="vendor-dashboard__balance-primary">
              <span className="nx-eyebrow">Available to pay out</span>

              {isLoading ? (
                <Skeleton variant="title" width="220px" height="40px" />
              ) : (
                <strong>{formatCurrency(balances?.available ?? 0)}</strong>
              )}

              <p>
                Released after the {balances?.returnWindowDays ?? 7}-day return
                window. Payouts are recorded by the NexaMart team.
              </p>
            </div>

            <dl className="vendor-dashboard__balance-grid">
              <div>
                <dt>Pending release</dt>
                <dd>
                  {isLoading ? (
                    <Skeleton variant="text" width="90px" />
                  ) : (
                    formatCurrency(balances?.pending ?? 0)
                  )}
                </dd>
              </div>

              <div>
                <dt>Paid to date</dt>
                <dd>
                  {isLoading ? (
                    <Skeleton variant="text" width="90px" />
                  ) : (
                    formatCurrency(balances?.paid ?? 0)
                  )}
                </dd>
              </div>

              <div>
                <dt>Lifetime net</dt>
                <dd>
                  {isLoading ? (
                    <Skeleton variant="text" width="90px" />
                  ) : (
                    formatCurrency(balances?.net ?? 0)
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {warnings.length > 0 && (
            <p className="vendor-dashboard__warning" role="status">
              {warnings.join(" ")}
            </p>
          )}

          <div className="nx-grid nx-grid--stats vendor-dashboard__stats">
            <StatCard
              label="Net earnings"
              value={totals?.net ?? 0}
              hint="Gross sales minus commission"
              icon={BadgeDollarSign}
              format="currency"
              loading={isLoading}
              index={0}
            />

            <StatCard
              label="Gross sales"
              value={totals?.gross ?? 0}
              hint={`${formatCount(totals?.orders)} orders in range`}
              icon={TrendingUp}
              format="currency"
              loading={isLoading}
              index={1}
            />

            <StatCard
              label="Commission"
              value={totals?.commission ?? 0}
              hint="NexaMart platform fee"
              icon={Receipt}
              format="currency"
              loading={isLoading}
              index={2}
            />

            <StatCard
              label="Delivered items"
              value={totals?.delivered?.items ?? 0}
              hint={`${formatCurrency(totals?.delivered?.net ?? 0)} net value`}
              icon={PackageCheck}
              format="number"
              loading={isLoading}
              index={3}
            />
          </div>

          <div className="vendor-dashboard__panels">
            <section
              className="nx-card vendor-dashboard__panel"
              aria-labelledby="vendor-status-breakdown"
            >
              <header className="nx-card__header">
                <div>
                  <h2
                    className="nx-card__title"
                    id="vendor-status-breakdown"
                  >
                    Fulfilment breakdown
                  </h2>
                  <p className="nx-card__hint">
                    {formatCount(statusTotal)} items in the selected range.
                  </p>
                </div>

                <span className="vendor-dashboard__panel-icon" aria-hidden="true">
                  <ChartNoAxesColumn size={17} />
                </span>
              </header>

              {isLoading ? (
                <div className="vendor-dashboard__bars-skeleton" aria-hidden="true">
                  {[0, 1, 2, 3].map((row) => (
                    <div key={row}>
                      <Skeleton
                        variant="text"
                        width={`${72 - row * 8}%`}
                        height="10px"
                      />
                      <Skeleton variant="rect" height="8px" />
                    </div>
                  ))}
                </div>
              ) : statusRows.length === 0 ? (
                <EmptyState
                  icon={ChartNoAxesColumn}
                  title="No items yet"
                  description="Once your products sell, each fulfilment stage appears here."
                />
              ) : (
                <ul className="vendor-dashboard__bars">
                  {statusRows.map((row) => {
                    const width = Math.max(
                      Math.round((row.count / statusMax) * 100),
                      row.count > 0 ? 4 : 0
                    );
                    const share = statusTotal
                      ? Math.round((row.count / statusTotal) * 100)
                      : 0;

                    return (
                      <li key={row.status}>
                        <div className="vendor-dashboard__bar-head">
                          <span>{row.label}</span>

                          <span className="vendor-dashboard__bar-value">
                            {formatCount(row.count)}
                            <em>({share}%)</em>
                          </span>
                        </div>

                        <div
                          className="vendor-dashboard__bar-track"
                          role="presentation"
                        >
                          <span
                            className={`vendor-dashboard__bar-fill vendor-dashboard__bar-fill--${row.tone}`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section
              className="nx-card vendor-dashboard__panel"
              aria-labelledby="vendor-recent-orders"
            >
              <header className="nx-card__header">
                <div>
                  <h2 className="nx-card__title" id="vendor-recent-orders">
                    Recent orders
                  </h2>
                  <p className="nx-card__hint">
                    Latest orders that include your products.
                  </p>
                </div>

                <Link to="/vendor/orders" className="vendor-dashboard__link">
                  All orders
                  <ArrowRight size={14} />
                </Link>
              </header>

              {isLoading ? (
                <div className="vendor-dashboard__orders-skeleton" aria-hidden="true">
                  {[0, 1, 2].map((row) => (
                    <div key={row}>
                      <Skeleton variant="text" width="46%" height="11px" />
                      <Skeleton variant="text" width="70%" height="9px" />
                    </div>
                  ))}
                </div>
              ) : orders.length === 0 ? (
                <EmptyState
                  icon={ShoppingBag}
                  title="No orders yet"
                  description="New orders land here as soon as a customer checks out."
                  action={
                    <Link to="/vendor/products" className="nx-btn nx-btn--gold">
                      Review your products
                    </Link>
                  }
                />
              ) : (
                <ul className="vendor-dashboard__orders">
                  {orders.map((order) => {
                    const itemCount =
                      order.itemSummary?.itemCount ?? order.items?.length ?? 0;

                    return (
                      <li
                        className="vendor-dashboard__order"
                        key={order._id || order.orderNumber}
                      >
                        <div className="vendor-dashboard__order-top">
                          <strong>{order.orderNumber || order._id}</strong>
                          <StatusBadge status={order.status} size="sm" />
                        </div>

                        <div className="vendor-dashboard__order-meta">
                          <span>{formatDate(order.createdAt)}</span>
                          <span aria-hidden="true">•</span>
                          <span>
                            {formatCount(itemCount)}{" "}
                            {itemCount === 1 ? "item" : "items"}
                          </span>
                          <span className="vendor-dashboard__order-net">
                            {formatCurrency(order.totals?.net ?? 0)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          <section
            className="vendor-dashboard__footer-card"
            aria-label="Payout information"
          >
            <span className="vendor-dashboard__footer-icon" aria-hidden="true">
              <Wallet size={18} />
            </span>

            <p>
              Earnings become available after the return window. Balances update
              automatically as items are delivered and returns expire.
            </p>

            <Link to="/vendor/earnings" className="vendor-dashboard__link">
              View earnings
              <ArrowRight size={14} />
            </Link>
          </section>
        </>
      )}
    </div>
  );
};

export default VendorDashboard;
