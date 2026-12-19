import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";

import adminOrderService from "../services/adminOrderService";
import {
  formatOrderDate,
  formatOrderPrice,
  getOrderStatusLabel,
} from "../../orders/utils/orderUtils";

import { StatusBadge } from "../../../components/ui";

import "./admin-order-details.css";

const STATUS_TRANSITIONS = {
  placed: ["confirmed"],
  confirmed: ["processing"],
  processing: ["shipped"],
  shipped: ["partially_delivered", "delivered"],
  partially_delivered: ["delivered"],
  delivered: [],
  cancelled: [],
};

const CANCELLABLE_STATUSES = ["placed", "confirmed", "processing"];

const formatDate = (value) => {
  if (!value) return "â€”";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "â€”"
    : formatOrderDate(date);
};

const getPaymentLabel = (status) =>
  ({
    pending: "Pending",
    paid: "Paid",
    failed: "Failed",
    partially_refunded: "Partially refunded",
    refunded: "Refunded",
  })[status] || status || "Unknown";

const getReturnStatusLabel = (status) =>
  ({
    pending: "Pending review",
    refunded: "Refunded",
    rejected: "Rejected",
    cancelled: "Cancelled",
  })[status] || status || "Pending";

const getPaymentMethodLabel = (method) =>
  ({
    cod: "Cash on Delivery",
  })[method] || method || "â€”";

const getCustomer = (order) => order?.customer || {};

const getItemName = (item) =>
  item.name ||
  item.productName ||
  item.product?.name ||
  item.sku ||
  "Product";

const getItemImage = (item) =>
  item.image || item.product?.image || "";

const getItemQuantity = (item) => Number(item.quantity) || 0;

const getItemPrice = (item) =>
  Number(item.unitPrice ?? item.price) || 0;

const getItemTotal = (item) =>
  Number(item.lineTotal) || getItemPrice(item) * getItemQuantity(item);

const getErrorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Request complete nahi ho saki. Dobara koshish karein.";

const AdminOrderDetails = () => {
  const { orderId } = useParams();

  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [decision, setDecision] = useState(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionRestock, setDecisionRestock] = useState(true);

  const loadOrder = useCallback(async (signal) => {
    setIsLoading(true);
    setError("");

    try {
      const result = await adminOrderService.getOrderById(
        orderId,
        { signal }
      );

      if (!signal?.aborted) {
        setOrder(
          result?.order
            ? {
                ...result.order,
                items: result.items || result.order.items || [],
                returns: result.returns || [],
                itemSummary: result.itemSummary || null,
              }
            : null
        );
        setNextStatus("");
      }
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(getErrorMessage(requestError));
      }
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, [orderId]);

  useEffect(() => {
    const controller = new AbortController();

    const timeoutId = setTimeout(() => {
      loadOrder(controller.signal);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [loadOrder]);

  const handleStatusUpdate = async (event) => {
    event.preventDefault();

    if (!nextStatus || actionLoading) return;

    setActionLoading(true);
    setActionError("");

    try {
      const updatedOrder = await adminOrderService.updateOrderStatus(
        orderId,
        { status: nextStatus }
      );

      if (updatedOrder) {
        setOrder(updatedOrder);
        setNextStatus("");
      } else {
        await loadOrder();
      }
    } catch (requestError) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelOrder = async (event) => {
    event.preventDefault();

    const reason = cancelReason.trim();

    if (reason.length < 5 || reason.length > 500 || actionLoading) {
      return;
    }

    setActionLoading(true);
    setActionError("");

    try {
      const updatedOrder = await adminOrderService.cancelOrder(
        orderId,
        reason
      );

      if (updatedOrder) {
        setOrder(updatedOrder);
      } else {
        await loadOrder();
      }

      setShowCancelDialog(false);
      setCancelReason("");
    } catch (requestError) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setActionLoading(false);
    }
  };

  const openDecision = (type, payload = {}) => {
    setActionError("");
    setDecision({ type, ...payload });
    setDecisionReason("");
    setDecisionRestock(true);
  };

  const closeDecision = () => {
    if (actionLoading) return;
    setDecision(null);
    setDecisionReason("");
  };

  const handleDecisionSubmit = async (event) => {
    event.preventDefault();

    if (!decision || actionLoading) return;

    const reason = decisionReason.trim();
    const reasonRequired = ["refund", "reject"].includes(
      decision.type
    );

    if (reasonRequired && (reason.length < 5 || reason.length > 500)) {
      return;
    }

    if (decision.type === "approve" && reason.length > 500) {
      return;
    }

    setActionLoading(true);
    setActionError("");

    try {
      if (decision.type === "refund") {
        await adminOrderService.refundOrderItem(
          orderId,
          decision.item._id,
          { reason, restock: decisionRestock }
        );
      } else if (decision.type === "approve") {
        await adminOrderService.approveReturn(decision.request._id, {
          note: reason,
          restock: decisionRestock,
        });
      } else if (decision.type === "reject") {
        await adminOrderService.rejectReturn(
          decision.request._id,
          reason
        );
      }

      setDecision(null);
      setDecisionReason("");
      await loadOrder();
    } catch (requestError) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setActionLoading(false);
    }
  };

  if (isLoading) {
    return (
      <main className="admin-order-details">
        <div className="admin-order-details__loading">
          <LoaderCircle size={28} />
          <span>Loading order details...</span>
        </div>
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="admin-order-details">
        <div className="admin-order-details__container">
          <Link to="/admin/orders" className="admin-order-details__back">
            <ArrowLeft size={16} />
            Back to orders
          </Link>

          <div className="admin-order-details__error">
            <XCircle size={30} />
            <h2>Unable to load order</h2>
            <p>{error || "Requested order nahi mila."}</p>

            <button
              type="button"
              onClick={() => loadOrder()}
              className="admin-order-details__primary-button"
            >
              <RefreshCw size={16} />
              Try again
            </button>
          </div>
        </div>
      </main>
    );
  }

  const customer = getCustomer(order);
  const items = Array.isArray(order.items) ? order.items : [];
  const returns = Array.isArray(order.returns) ? order.returns : [];
  const allowedStatuses = STATUS_TRANSITIONS[order.status] || [];
  const canCancel = CANCELLABLE_STATUSES.includes(order.status);

  const addressLines = [
    customer.addressLine1,
    customer.addressLine2,
    customer.city,
    customer.province,
    customer.postalCode,
  ].filter(Boolean);

  const deliveryFee = Number(order.deliveryFee) || 0;
  const subtotal = Number(order.subtotal) || 0;
  const total = Number(order.total) || 0;

  const history = Array.isArray(order.statusHistory)
    ? [...order.statusHistory].reverse()
    : [];

  return (
    <main className="admin-order-details">
      <div className="admin-order-details__container">
        <header className="admin-order-details__header">
          <div>
            <Link
              to="/admin/orders"
              className="admin-order-details__back"
            >
              <ArrowLeft size={16} />
              Back to orders
            </Link>

            <span className="admin-order-details__eyebrow">
              ORDER MANAGEMENT
            </span>

            <h1>Order Details</h1>

            <p>
              Review order information and manage its fulfilment.
            </p>
          </div>

          <span className="admin-order-details__secure">
            <ShieldCheck size={16} />
            Admin access
          </span>
        </header>

        <section className="admin-order-details__order-banner">
          <div>
            <span>ORDER REFERENCE</span>
            <h2>{order.orderNumber || order._id}</h2>
            <p>Placed on {formatDate(order.createdAt)}</p>
          </div>

          <StatusBadge status={order.status} />
        </section>

        {actionError && (
          <div className="admin-order-details__action-error" role="alert">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError("")}
              aria-label="Dismiss error"
            >
              <X size={17} />
            </button>
          </div>
        )}

        <div className="admin-order-details__grid">
          <div className="admin-order-details__main">
            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <div>
                  <Package size={19} />
                  <h2>Ordered items</h2>
                </div>

                <span>{items.length} products</span>
              </div>

              {items.length === 0 ? (
                <p className="admin-order-details__muted">
                  No order items available.
                </p>
              ) : (
                <div className="admin-order-details__items">
                  {items.map((item, index) => (
                    <div
                      className="admin-order-details__item"
                      key={item._id || item.productId || `${item.sku}-${index}`}
                    >
                      <div className="admin-order-details__item-image">
                        {getItemImage(item) ? (
                          <img
                            src={getItemImage(item)}
                            alt={getItemName(item)}
                            loading="lazy"
                          />
                        ) : (
                          <Package size={22} />
                        )}
                      </div>

                      <div className="admin-order-details__item-info">
                        <strong>{getItemName(item)}</strong>
                        <small>
                          Item status: {item.status || "placed"}
                          {Number(item.refundedAmount) > 0 &&
                            ` · Refunded ${formatOrderPrice(
                              item.refundedAmount
                            )}`}
                        </small>
                        <span>SKU: {item.sku || "â€”"}</span>
                        <small>
                          {getItemQuantity(item)} Ã—{" "}
                          {formatOrderPrice(getItemPrice(item))}
                        </small>
                      </div>

                      <div className="admin-order-details__item-side">
                        <strong className="admin-order-details__item-total">
                          {formatOrderPrice(getItemTotal(item))}
                        </strong>

                        {item.status === "delivered" &&
                          Number(item.lineTotal || 0) -
                            Number(item.refundedAmount || 0) > 0 && (
                            <button
                              type="button"
                              className="admin-order-details__mini-button"
                              onClick={() =>
                                openDecision("refund", { item })
                              }
                              disabled={actionLoading}
                            >
                              <RotateCcw size={13} />
                              Refund item
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <div>
                  <RotateCcw size={19} />
                  <h2>Returns & refunds</h2>
                </div>

                <span>{returns.length} requests</span>
              </div>

              {returns.length === 0 ? (
                <p className="admin-order-details__muted">
                  No return requests for this order.
                </p>
              ) : (
                <div className="admin-order-details__returns">
                  {returns.map((request) => (
                    <div
                      className="admin-order-details__return"
                      key={request._id}
                    >
                      <div className="admin-order-details__return-info">
                        <strong>
                          {request.product?.name || "Product"}
                        </strong>
                        <span>
                          {request.product?.sku} · Qty{" "}
                          {request.quantity} ·{" "}
                          {formatOrderPrice(request.amount)}
                        </span>
                        <span>
                          {formatDate(
                            request.refundedAt || request.createdAt
                          )}{" "}
                          · {request.source === "admin"
                            ? "Admin initiated"
                            : "Customer request"}
                        </span>
                        <p>Reason: {request.reason}</p>

                        {request.decisionNote && (
                          <p>
                            {request.status === "rejected"
                              ? "Note"
                              : "Decision note"}
                            : {request.decisionNote}
                          </p>
                        )}
                      </div>

                      <div className="admin-order-details__return-side">
                        <StatusBadge
                          status={request.status}
                          label={getReturnStatusLabel(
                            request.status
                          )}
                          size="sm"
                        />

                        {request.status === "refunded" && (
                          <span className="admin-order-details__return-amount">
                            Refunded{" "}
                            {formatOrderPrice(request.refundAmount)}
                          </span>
                        )}

                        {request.status === "pending" && (
                          <div className="admin-order-details__return-actions">
                            <button
                              type="button"
                              className="admin-order-details__mini-button admin-order-details__mini-button--approve"
                              onClick={() =>
                                openDecision("approve", { request })
                              }
                              disabled={actionLoading}
                            >
                              Approve & refund
                            </button>

                            <button
                              type="button"
                              className="admin-order-details__mini-button admin-order-details__mini-button--reject"
                              onClick={() =>
                                openDecision("reject", { request })
                              }
                              disabled={actionLoading}
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <div>
                  <Clock3 size={19} />
                  <h2>Order history</h2>
                </div>
              </div>

              {history.length === 0 ? (
                <p className="admin-order-details__muted">
                  No status history available.
                </p>
              ) : (
                <div className="admin-order-details__history">
                  {history.map((entry, index) => (
                    <div
                      className="admin-order-details__history-item"
                      key={entry._id || `${entry.status}-${index}`}
                    >
                      <span className="admin-order-details__history-marker">
                        <CheckCircle2 size={16} />
                      </span>

                      <div>
                        <strong>
                          {getOrderStatusLabel(entry.status)}
                        </strong>

                        <span>{formatDate(entry.changedAt || entry.createdAt)}</span>

                        {entry.note && <p>{entry.note}</p>}
                        {entry.reason && <p>{entry.reason}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="admin-order-details__sidebar">
            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <h2>Customer information</h2>
              </div>

              <div className="admin-order-details__information">
                <strong>{customer.fullName || "Guest customer"}</strong>
                <span>{customer.email || "No email available"}</span>
                <span>{customer.phone || "No phone available"}</span>
              </div>
            </section>

            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <div>
                  <MapPin size={19} />
                  <h2>Delivery address</h2>
                </div>
              </div>

              <div className="admin-order-details__information">
                {addressLines.length > 0 ? (
                  addressLines.map((line, index) => (
                    <span key={`${line}-${index}`}>{line}</span>
                  ))
                ) : (
                  <span>Address not available</span>
                )}
              </div>
            </section>

            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <h2>Payment summary</h2>
              </div>

              <div className="admin-order-details__information">
                <span>
                  Method: {getPaymentMethodLabel(order.paymentMethod)}
                </span>

                <span>
                  Payment status:{" "}
                  <strong>{getPaymentLabel(order.paymentStatus)}</strong>
                </span>
              </div>

              <div className="admin-order-details__summary">
                <div>
                  <span>Subtotal</span>
                  <strong>{formatOrderPrice(subtotal)}</strong>
                </div>

                <div>
                  <span>Delivery fee</span>
                  <strong>
                    {order.deliveryFee == null
                      ? "To be confirmed"
                      : formatOrderPrice(deliveryFee)}
                  </strong>
                </div>

                <div className="admin-order-details__grand-total">
                  <span>Order total</span>
                  <strong>{formatOrderPrice(total)}</strong>
                </div>
              </div>
            </section>

            <section className="admin-order-details__card">
              <div className="admin-order-details__card-heading">
                <h2>Manage order</h2>
              </div>

              {allowedStatuses.length > 0 ? (
                <form
                  className="admin-order-details__actions"
                  onSubmit={handleStatusUpdate}
                >
                  <label htmlFor="next-order-status">
                    Update order status
                  </label>

                  <select
                    id="next-order-status"
                    value={nextStatus}
                    onChange={(event) => setNextStatus(event.target.value)}
                    disabled={actionLoading}
                    required
                  >
                    <option value="">Select next status</option>

                    {allowedStatuses.map((status) => (
                      <option key={status} value={status}>
                        {getOrderStatusLabel(status)}
                      </option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    className="admin-order-details__primary-button"
                    disabled={!nextStatus || actionLoading}
                  >
                    {actionLoading ? (
                      <LoaderCircle size={16} />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                    Update status
                  </button>
                </form>
              ) : (
                <p className="admin-order-details__muted">
                  This order has reached its final status.
                </p>
              )}

              {canCancel && (
                <button
                  type="button"
                  className="admin-order-details__cancel-button"
                  onClick={() => {
                    setActionError("");
                    setShowCancelDialog(true);
                  }}
                  disabled={actionLoading}
                >
                  <XCircle size={16} />
                  Cancel order
                </button>
              )}

              <button
                type="button"
                className="admin-order-details__refresh"
                onClick={() => loadOrder()}
                disabled={actionLoading}
              >
                <RefreshCw size={15} />
                Refresh order
              </button>
            </section>
          </aside>
        </div>
      </div>

      {showCancelDialog && (
        <div
          className="admin-order-details__modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !actionLoading
            ) {
              setShowCancelDialog(false);
            }
          }}
        >
          <section
            className="admin-order-details__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
          >
            <div className="admin-order-details__modal-heading">
              <div>
                <span className="admin-order-details__modal-icon">
                  <XCircle size={21} />
                </span>

                <div>
                  <h2 id="cancel-order-title">Cancel this order?</h2>
                  <p>
                    This action will restore the reserved product stock.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCancelDialog(false)}
                disabled={actionLoading}
                aria-label="Close dialog"
              >
                <X size={19} />
              </button>
            </div>

            <form
              className="admin-order-details__cancel-form"
              onSubmit={handleCancelOrder}
            >
              <label htmlFor="admin-cancel-reason">
                Cancellation reason
              </label>

              <textarea
                id="admin-cancel-reason"
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                placeholder="Enter a clear reason for cancelling this order..."
                rows={4}
                minLength={5}
                maxLength={500}
                required
                disabled={actionLoading}
              />

              <span className="admin-order-details__character-count">
                {cancelReason.trim().length}/500 characters
              </span>

              <div className="admin-order-details__modal-actions">
                <button
                  type="button"
                  className="admin-order-details__secondary-button"
                  onClick={() => setShowCancelDialog(false)}
                  disabled={actionLoading}
                >
                  Keep order
                </button>

                <button
                  type="submit"
                  className="admin-order-details__danger-button"
                  disabled={
                    actionLoading ||
                    cancelReason.trim().length < 5 ||
                    cancelReason.trim().length > 500
                  }
                >
                  {actionLoading && (
                    <LoaderCircle size={16} />
                  )}
                  Confirm cancellation
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {decision && (
        <div
          className="admin-order-details__modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !actionLoading
            ) {
              closeDecision();
            }
          }}
        >
          <section
            className="admin-order-details__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-decision-title"
          >
            <div className="admin-order-details__modal-heading">
              <div>
                <span className="admin-order-details__modal-icon">
                  <RotateCcw size={21} />
                </span>

                <div>
                  <h2 id="return-decision-title">
                    {decision.type === "refund"
                      ? "Refund this item?"
                      : decision.type === "approve"
                        ? "Approve return & refund?"
                        : "Reject return request?"}
                  </h2>

                  <p>
                    {decision.type === "reject"
                      ? "The customer will see your rejection note on the order."
                      : "The full remaining item value will be recorded as refunded and the vendor ledger adjusted. This cannot be undone."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeDecision}
                disabled={actionLoading}
                aria-label="Close dialog"
              >
                <X size={19} />
              </button>
            </div>

            <form
              className="admin-order-details__cancel-form"
              onSubmit={handleDecisionSubmit}
            >
              <label htmlFor="return-decision-reason">
                {decision.type === "approve"
                  ? "Decision note (optional)"
                  : decision.type === "reject"
                    ? "Rejection reason"
                    : "Refund reason"}
              </label>

              <textarea
                id="return-decision-reason"
                value={decisionReason}
                onChange={(event) =>
                  setDecisionReason(event.target.value)
                }
                placeholder={
                  decision.type === "approve"
                    ? "Optional note for the records..."
                    : "Enter a clear reason (minimum 5 characters)..."
                }
                rows={4}
                maxLength={500}
                required={decision.type !== "approve"}
                disabled={actionLoading}
              />

              <span className="admin-order-details__character-count">
                {decisionReason.trim().length}/500 characters
              </span>

              {decision.type !== "reject" && (
                <label className="admin-order-details__checkbox">
                  <input
                    type="checkbox"
                    checked={decisionRestock}
                    onChange={(event) =>
                      setDecisionRestock(event.target.checked)
                    }
                    disabled={actionLoading}
                  />
                  Restock the returned item quantity
                </label>
              )}

              <div className="admin-order-details__modal-actions">
                <button
                  type="button"
                  className="admin-order-details__secondary-button"
                  onClick={closeDecision}
                  disabled={actionLoading}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={
                    decision.type === "reject"
                      ? "admin-order-details__danger-button"
                      : "admin-order-details__primary-button"
                  }
                  disabled={
                    actionLoading ||
                    (decision.type !== "approve" &&
                      (decisionReason.trim().length < 5 ||
                        decisionReason.trim().length > 500))
                  }
                >
                  {actionLoading && <LoaderCircle size={16} />}
                  {decision.type === "refund"
                    ? "Confirm refund"
                    : decision.type === "approve"
                      ? "Approve & refund"
                      : "Reject request"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
};

export default AdminOrderDetails;