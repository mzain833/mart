import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  MapPin,
  Package,
  RefreshCw,
  User,
  Wallet,
} from "lucide-react";

import {
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { formatCurrency } from "../../../lib/formatCurrency";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import OrderStatusDialog from "../components/OrderStatusDialog";
import vendorService from "../services/vendorService";

import "./vendor-order-details.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) => NUMBER_FORMATTER.format(Number(value) || 0);

const formatLocation = (shipping) => {
  const parts = [shipping?.area, shipping?.city, shipping?.province].filter(
    Boolean
  );

  return parts.length > 0 ? parts.join(", ") : "—";
};

const DELIVERY_LABELS = Object.freeze({
  standard: "Standard delivery",
  express: "Express delivery",
});

const PAYMENT_LABELS = Object.freeze({
  cod: "Cash on delivery",
  card: "Card",
  bank_transfer: "Bank transfer",
});

const humanize = (value = "") =>
  String(value)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());

const formatDeliveryMethod = (value) =>
  value ? DELIVERY_LABELS[value] ?? humanize(value) : "—";

const formatPaymentMethod = (value) =>
  value ? PAYMENT_LABELS[value] ?? humanize(value) : "—";

const FLASH_DURATION = 1800;

const VendorOrderDetails = () => {
  const { orderId } = useParams();

  const [order, setOrder] = useState(null);
  const [returns, setReturns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialogItem, setDialogItem] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [flashItemId, setFlashItemId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setIsLoading(true);
      setError("");
      setNotFound(false);

      try {
        const result = await vendorService.getOrderById(orderId, {
          signal: controller.signal,
        });

        if (!active) return;

        setOrder(result?.order ?? null);
        setReturns(Array.isArray(result?.returns) ? result.returns : []);
        setIsLoading(false);
      } catch (requestError) {
        if (!active || requestError?.code === "ERR_CANCELED") return;

        const status = requestError?.response?.status;

        setOrder(null);
        setNotFound(status === 404);
        setError(
          status === 404
            ? "This order isn't in your records."
            : getApiErrorMessage(requestError, "We couldn't open this order.")
        );
        setIsLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [orderId, reloadKey]);

  // Let the updated row glow briefly, then return to its resting style.
  useEffect(() => {
    if (!flashItemId) return undefined;

    const timer = window.setTimeout(() => setFlashItemId(null), FLASH_DURATION);

    return () => window.clearTimeout(timer);
  }, [flashItemId]);

  const retry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const openStatusDialog = (item) => {
    setDialogItem({
      _id: item._id,
      itemId: item._id,
      sku: item.sku,
      currentStatus: item.status,
    });
  };

  const handleStatusUpdate = async ({ nextStatus, reason }) => {
    if (!dialogItem || isUpdating) return;

    setIsUpdating(true);

    try {
      const result = await vendorService.updateOrderItemStatus(
        orderId,
        dialogItem.itemId,
        { status: nextStatus, reason: reason || "" }
      );

      if (result?.order) {
        setOrder(result.order);
      } else {
        retry();
      }

      setFlashItemId(dialogItem.itemId);
      setDialogItem(null);
      toast.success(
        nextStatus === "cancelled"
          ? "Order item cancelled."
          : "Order item status updated."
      );
    } catch (requestError) {
      toast.error(
        getApiErrorMessage(
          requestError,
          "We couldn't update the order item status."
        )
      );
    } finally {
      setIsUpdating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="nx-page vendor-order-details">
        <PageHeader
          eyebrow="Orders"
          title="Order details"
          subtitle="Loading this order…"
        />

        <div
          className="vendor-order-details__loading"
          aria-hidden="true"
        >
          <Skeleton variant="text" width="180px" height="14px" />
          <Skeleton variant="rect" height="56px" />
          <Skeleton variant="rect" height="56px" />
          <Skeleton variant="rect" height="56px" />
          <Skeleton variant="rect" height="140px" />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="nx-page vendor-order-details">
        <PageHeader
          eyebrow="Orders"
          title="Order details"
          subtitle="This order could not be opened."
        />

        <div className="vendor-order-details__notice">
          <span className="vendor-order-details__notice-icon" aria-hidden="true">
            <Package size={22} />
          </span>

          <div>
            <h2>This order isn&apos;t in your records</h2>
            <p>
              It may have been removed, or the link points at an order that
              doesn&apos;t contain any of your products.
            </p>

            <Link to="/vendor/orders" className="nx-btn nx-btn--gold">
              Back to orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="nx-page vendor-order-details">
        <PageHeader
          eyebrow="Orders"
          title="Order details"
          subtitle="This order could not be opened."
        />

        <ErrorState
          title="We couldn't open this order"
          message={error}
          onRetry={retry}
        />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="nx-page vendor-order-details">
        <PageHeader
          eyebrow="Orders"
          title="Order details"
          subtitle="No order data is available for this link."
        />

        <div className="vendor-order-details__notice">
          <span className="vendor-order-details__notice-icon" aria-hidden="true">
            <Package size={22} />
          </span>

          <div>
            <h2>Nothing to show here</h2>
            <p>Try going back to the order list and opening the order again.</p>

            <Link to="/vendor/orders" className="nx-btn nx-btn--gold">
              Back to orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const subtotal = order.totals?.subtotal ?? 0;
  const commission = order.totals?.commission ?? 0;
  const net = order.totals?.net ?? 0;
  const cancelledSubtotal = order.totals?.cancelledSubtotal ?? 0;

  return (
    <div className="nx-page vendor-order-details">
      <PageHeader
        eyebrow="Order details"
        title={order.orderNumber || "Order"}
        subtitle={`Placed ${formatOrderDate(order.createdAt)} · ${
          items.length
        } ${items.length === 1 ? "item" : "items"}`}
        actions={
          <>
            <Link to="/vendor/orders" className="nx-btn nx-btn--ghost">
              <ArrowLeft size={16} />
              Back to orders
            </Link>

            <button
              type="button"
              className="nx-btn nx-btn--ghost"
              onClick={retry}
              disabled={isUpdating}
            >
              <RefreshCw
                size={16}
                className={isUpdating ? "vendor-order-details__spin" : ""}
              />
              Refresh
            </button>

            <StatusBadge status={order.status} />
          </>
        }
      />

      <div className="vendor-order-details__body">
        <div className="vendor-order-details__main">
          <section
            className="nx-card vendor-order-details__items-card"
            aria-label="Order items"
          >
            <header className="vendor-order-details__card-head">
              <div>
                <h2 className="nx-card__title">Items in this order</h2>
                <p className="nx-card__hint">
                  Update the fulfilment status of each item as you pack and ship.
                </p>
              </div>
            </header>

            {items.length === 0 ? (
              <p className="vendor-order-details__empty-items">
                No items from your catalog are attached to this order.
              </p>
            ) : (
              <div className="nx-table-wrap vendor-order-details__table-wrap">
                <table className="nx-table vendor-order-details__table">
                  <caption className="vendor-order-details__sr-only">
                    Order items with quantity, price, status and status action
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Product</th>
                      <th scope="col" className="is-numeric">
                        Qty
                      </th>
                      <th scope="col" className="is-numeric">
                        Unit price
                      </th>
                      <th scope="col" className="is-numeric">
                        Line total
                      </th>
                      <th scope="col">Status</th>
                      <th scope="col">
                        <span className="vendor-order-details__sr-only">
                          Action
                        </span>
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {items.map((item) => {
                      const isFinal =
                        item.status === "delivered" ||
                        item.status === "cancelled";

                      return (
                        <tr
                          key={item._id}
                          className={
                            flashItemId === item._id
                              ? "vendor-order-details__row--flash"
                              : undefined
                          }
                        >
                          <td>
                            <div className="vendor-order-details__item-cell">
                              <span className="vendor-order-details__product-name">
                                {item.sku || "Product"}
                              </span>
                              <span className="vendor-order-details__product-meta">
                                {item.sku ? "SKU" : "Catalog item"}
                                {Number(item.refundedAmount) > 0 &&
                                  ` · Refunded ${formatCurrency(
                                    item.refundedAmount
                                  )}`}
                              </span>
                            </div>
                          </td>

                          <td className="is-numeric">
                            <span className="vendor-order-details__quantity">
                              {formatNumber(item.quantity)}
                            </span>
                          </td>

                          <td className="is-numeric">
                            <span className="vendor-order-details__unit-price">
                              {formatCurrency(item.unitPrice)}
                            </span>
                          </td>

                          <td className="is-numeric">
                            <span className="vendor-order-details__line-total">
                              {formatCurrency(item.lineTotal)}
                            </span>
                          </td>

                          <td>
                            <StatusBadge status={item.status} size="sm" />
                          </td>

                          <td className="vendor-order-details__action-cell">
                            {isFinal ? (
                              <span className="vendor-order-details__locked">
                                Final
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="vendor-order-details__update"
                                onClick={() => openStatusDialog(item)}
                                aria-label={`Update the status of ${
                                  item.sku || "this item"
                                }`}
                              >
                                Update status
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section
            className="nx-card vendor-order-details__returns-card"
            aria-label="Returns and refunds"
          >
            <header className="vendor-order-details__card-head">
              <div>
                <h2 className="nx-card__title">Returns & refunds</h2>
                <p className="nx-card__hint">
                  Read-only view. Admin approves returns and reverses vendor
                  earnings in your ledger.
                </p>
              </div>
            </header>

            {returns.length === 0 ? (
              <p className="vendor-order-details__empty-items">
                No return requests for your items in this order.
              </p>
            ) : (
              <ul className="vendor-order-details__returns-list">
                {returns.map((request) => (
                  <li
                    className="vendor-order-details__return-item"
                    key={request._id}
                  >
                    <div>
                      <strong>
                        {request.product?.name || "Product"}
                      </strong>
                      <span>
                        {request.product?.sku} · Qty {request.quantity} ·{" "}
                        {formatCurrency(request.amount)}
                      </span>
                      <p>{request.reason}</p>
                    </div>

                    <div className="vendor-order-details__return-meta">
                      <StatusBadge
                        status={request.status}
                        label={
                          {
                            pending: "Pending review",
                            refunded: "Refunded",
                            rejected: "Rejected",
                            cancelled: "Cancelled",
                          }[request.status] || request.status
                        }
                        size="sm"
                      />

                      {request.status === "refunded" && (
                        <span>
                          {formatCurrency(request.refundAmount)}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="vendor-order-details__side">
          <section className="nx-card vendor-order-details__card">
            <header className="vendor-order-details__card-head">
              <h2 className="nx-card__title">
                <User size={16} aria-hidden="true" />
                Customer
              </h2>
            </header>

            <dl className="vendor-order-details__list">
              <div>
                <dt>Name</dt>
                <dd>{order.customer?.fullName || "—"}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd className="vendor-order-details__wrap">
                  {order.customer?.email || "—"}
                </dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{order.customer?.phone || "—"}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd className="vendor-order-details__wrap">
                  {[
                    order.customer?.addressLine1,
                    order.customer?.addressLine2,
                  ]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="nx-card vendor-order-details__card">
            <header className="vendor-order-details__card-head">
              <h2 className="nx-card__title">
                <MapPin size={16} aria-hidden="true" />
                Delivery
              </h2>
            </header>

            <dl className="vendor-order-details__list">
              <div>
                <dt>Method</dt>
                <dd>{formatDeliveryMethod(order.deliveryMethod)}</dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>{formatPaymentMethod(order.paymentMethod)}</dd>
              </div>
              <div>
                <dt>Zone</dt>
                <dd>{order.shipping?.zoneName || "—"}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd className="vendor-order-details__wrap">
                  {formatLocation(order.shipping)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="nx-card vendor-order-details__card vendor-order-details__earnings-card">
            <header className="vendor-order-details__card-head">
              <h2 className="nx-card__title">
                <Wallet size={16} aria-hidden="true" />
                Earnings
              </h2>
            </header>

            <dl className="vendor-order-details__list">
              <div>
                <dt>Subtotal</dt>
                <dd className="vendor-order-details__amount">
                  {formatCurrency(subtotal)}
                </dd>
              </div>
              <div>
                <dt>Commission</dt>
                <dd className="vendor-order-details__amount">
                  − {formatCurrency(commission)}
                </dd>
              </div>

              <div className="vendor-order-details__net-row">
                <dt>Net to you</dt>
                <dd className="vendor-order-details__amount vendor-order-details__net">
                  {formatCurrency(net)}
                </dd>
              </div>

              {cancelledSubtotal > 0 && (
                <div>
                  <dt>Cancelled</dt>
                  <dd className="vendor-order-details__amount vendor-order-details__cancelled">
                    {formatCurrency(cancelledSubtotal)}
                  </dd>
                </div>
              )}
            </dl>

            <p className="vendor-order-details__earnings-note">
              Amounts reflect the items in this order that belong to your store.
            </p>
          </section>
        </aside>
      </div>

      <OrderStatusDialog
        key={dialogItem?._id ?? "closed"}
        isOpen={Boolean(dialogItem)}
        item={dialogItem}
        isSubmitting={isUpdating}
        onConfirm={handleStatusUpdate}
        onClose={() => {
          if (!isUpdating) setDialogItem(null);
        }}
      />
    </div>
  );
};

export default VendorOrderDetails;
