import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  CheckCircle2,
  Info,
  RefreshCw,
  ShoppingBag,
  Store,
  X,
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
import { formatCurrency } from "../../../lib/formatCurrency";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import useVendorOrders, {
  ORDER_STATUS_FILTERS,
  ORDER_SORT_OPTIONS,
} from "../hooks/useVendorOrders";

import "./vendor-orders.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const VendorOrders = () => {
  const location = useLocation();
  const {
    orders,
    pagination,
    isLoading,
    error,
    notEnabled,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
  } = useVendorOrders();

  const [flash, setFlash] = useState(location.state?.flash ?? null);

  const hasActiveFilters =
    Boolean(filters.search) ||
    filters.status !== "all" ||
    Boolean(filters.from) ||
    Boolean(filters.to) ||
    filters.sort !== "newest";

  if (notEnabled) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Orders"
          title="Orders"
          subtitle="Track and manage your vendor orders here."
        />

        <div className="vendor-orders__notice">
          <span className="vendor-orders__notice-icon" aria-hidden="true">
            <Store size={22} />
          </span>

          <div>
            <h2>Vendor self-service is not enabled yet</h2>
            <p>
              The marketplace team has not switched on the vendor workspace for
              this environment, so your orders cannot be loaded right now.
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

  return (
    <div className="nx-page vendor-orders">
      <PageHeader
        eyebrow="Orders"
        title="Orders"
        subtitle="Track customer orders and update item fulfilment status."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw
              size={16}
              className={isLoading ? "vendor-orders__spin" : ""}
            />
            Refresh
          </button>
        }
      />

      {flash && (
        <div
          className={`vendor-orders__flash vendor-orders__flash--${
            flash.tone === "warning" ? "warning" : "success"
          }`}
          role="status"
        >
          <span className="vendor-orders__flash-icon" aria-hidden="true">
            {flash.tone === "warning" ? (
              <Info size={17} />
            ) : (
              <CheckCircle2 size={17} />
            )}
          </span>

          <p>{flash.message}</p>

          <button
            type="button"
            className="vendor-orders__flash-close"
            onClick={() => setFlash(null)}
            aria-label="Dismiss message"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <FilterBar
        searchValue={filters.search}
        onSearchChange={(value) => updateFilters({ search: value.trim() })}
        searchPlaceholder="Search by order number or customer"
        searchLabel="Search orders"
        selects={[
          {
            key: "status",
            label: "Item status",
            value: filters.status,
            options: ORDER_STATUS_FILTERS,
          },
          {
            key: "sort",
            label: "Sort",
            value: filters.sort,
            options: ORDER_SORT_OPTIONS,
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
          title="We couldn't load your orders"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section
          className="nx-card vendor-orders__panel"
          aria-label="Order list"
        >
          <header className="vendor-orders__panel-head">
            <div>
              <h2 className="nx-card__title">
                {hasActiveFilters ? "Matching orders" : "All orders"}
              </h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading your orders…"
                  : `${formatNumber(pagination?.total)} ${
                      pagination?.total === 1 ? "order" : "orders"
                    } in this view`}
              </p>
            </div>

            <span className="vendor-orders__panel-icon" aria-hidden="true">
              <ShoppingBag size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="vendor-orders__skeletons" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <div className="vendor-orders__skeleton-row" key={index}>
                  <Skeleton variant="rect" width="120px" height="16px" />
                  <div className="vendor-orders__skeleton-lines">
                    <Skeleton variant="text" width="30%" height="12px" />
                    <Skeleton variant="text" width="45%" height="10px" />
                    <Skeleton variant="text" width="80px" height="11px" />
                    <Skeleton variant="rect" width="72px" height="22px" />
                    <Skeleton variant="rect" width="110px" height="16px" />
                  </div>
                </div>
              ))}
            </div>
          ) : orders.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={ShoppingBag}
                title="No orders match these filters"
                description="Try a different status, date range or search term, or clear the filters to see all orders."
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
                icon={ShoppingBag}
                title="No orders yet"
                description="Your customer orders will appear here as they come in. Update item fulfilment status from the order details page."
                action={
                  <Link to="/vendor" className="nx-btn nx-btn--gold">
                    Back to dashboard
                  </Link>
                }
              />
            )
          ) : (
            <div className="nx-table-wrap vendor-orders__table-wrap">
              <table className="nx-table vendor-orders__table">
                <thead>
                  <tr>
                    <th scope="col">Order number</th>
                    <th scope="col">Customer</th>
                    <th scope="col" className="is-numeric">
                      Items
                    </th>
                    <th scope="col" className="is-numeric">
                      Subtotal
                    </th>
                    <th scope="col" className="is-numeric">
                      Net
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="vendor-orders__sr-only">Date</span>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {orders.map((order) => {
                    const itemCount = order.itemSummary?.itemCount ?? 0;

                    return (
                      <tr key={order._id}>
                        <td>
                          <Link
                            to={`/vendor/orders/${order._id}`}
                            className="vendor-orders__order-link"
                          >
                            {order.orderNumber}
                          </Link>
                        </td>

                        <td>
                          <div className="vendor-orders__customer-cell">
                            <span className="vendor-orders__customer-name">
                              {order.customer?.fullName || "—"}
                            </span>
                            <span className="vendor-orders__customer-email">
                              {order.customer?.email || "—"}
                            </span>
                          </div>
                        </td>

                        <td className="is-numeric">
                          <span className="vendor-orders__item-count">
                            {formatNumber(itemCount)}
                          </span>
                        </td>

                        <td className="is-numeric">
                          <span className="vendor-orders__subtotal">
                            {formatCurrency(order.totals?.subtotal ?? 0)}
                          </span>
                        </td>

                        <td className="is-numeric">
                          <span className="vendor-orders__net">
                            {formatCurrency(order.totals?.net ?? 0)}
                          </span>
                        </td>

                        <td>
                          <StatusBadge status={order.status} size="sm" />
                        </td>

                        <td className="is-numeric">
                          <span className="vendor-orders__date">
                            {formatOrderDate(order.createdAt)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!isLoading && orders.length > 0 && (
            <Pagination pagination={pagination} onChange={setPage} />
          )}
        </section>
      )}
    </div>
  );
};

export default VendorOrders;
