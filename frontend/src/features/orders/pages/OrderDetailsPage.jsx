import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Package,
  MapPin,
  CreditCard,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";

import MainLayout from "../../../layouts/MainLayout";
import useAccount from "../../account/hooks/useAccount";
import AccountHeader from "../../account/components/AccountHeader";
import AccountSidebar from "../../account/components/AccountSidebar";

import orderService from "../services/orderService";

import OrderStatusTimeline from "../components/OrderStatusTimeline";
import CancelOrderDialog from "../components/CancelOrderDialog";
import ReturnRequestDialog from "../components/ReturnRequestDialog";
import ReviewDialog from "../../reviews/components/ReviewDialog";
import { productService } from "../../products/services/productService";

import {
  formatOrderPrice,
  formatOrderDate,
  getOrderStatusLabel,
} from "../utils/orderUtils";

import { ConfirmDialog, StatusBadge } from "../../../components/ui";

import "../../reviews/reviews.css";
import "../../account/account.css";

const getItemName = (item) =>
  item.product?.name ||
  item.productName ||
  item.name ||
  item.sku ||
  "Product";

const getItemLineTotal = (item) =>
  Number(
    item.lineTotal ??
      item.totalPrice ??
      Number(item.unitPrice ?? item.price ?? item.product?.price ?? 0) *
        Number(item.quantity ?? 0)
  );

const getPaymentStatusLabel = (status) =>
  ({
    pending: "Pending",
    paid: "Paid",
    failed: "Failed",
    partially_refunded: "Partially Refunded",
    refunded: "Refunded",
  })[status] || status || "Pending";

const getReturnStatusLabel = (status) =>
  ({
    pending: "Pending review",
    refunded: "Refunded",
    rejected: "Rejected",
    cancelled: "Cancelled",
  })[status] || status || "Pending";

const OrderDetailsPage = () => {
  const { orderId } = useParams();
  const { currentUser } = useAccount();

  const [order, setOrder] = useState(null);
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const [returnTarget, setReturnTarget] = useState(null);
  const [requestingReturn, setRequestingReturn] = useState(false);
  const [returnError, setReturnError] = useState("");
  const [cancellingReturnId, setCancellingReturnId] = useState("");

  const [reviewDialog, setReviewDialog] = useState(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewDeleteTarget, setReviewDeleteTarget] = useState(null);
  const [deletingReview, setDeletingReview] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!orderId) {
      setLoadError("Invalid order reference.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError("");

    try {
      const result = await orderService.getMyOrderById(orderId);

      if (!result?.order) {
        throw new Error("Order details could not be found.");
      }

      setOrder(result.order);
      setReturns(result.returns || []);
    } catch (error) {
      setOrder(null);
      setReturns([]);
      setLoadError(
        error.response?.data?.message ||
          error.message ||
          "Unable to load order details."
      );
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      loadOrder();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadOrder]);

  const canCancel =
    order &&
    ["placed", "confirmed", "processing"].includes(order.status);

  const handleCancelOrder = async (reason) => {
    if (!order || cancelling) return;

    setCancelling(true);
    setCancelError("");

    try {
      const updatedOrder = await orderService.cancelOrder(
        order._id || order.id,
        reason
      );

      if (updatedOrder) {
        setOrder(updatedOrder);
      } else {
        await loadOrder();
      }

      setShowCancelDialog(false);
    } catch (error) {
      setCancelError(
        error.response?.data?.message ||
          error.message ||
          "Unable to cancel your order."
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleRequestReturn = async (reason) => {
    if (!order || !returnTarget || requestingReturn) return;

    setRequestingReturn(true);
    setReturnError("");

    try {
      await orderService.requestItemReturn(
        order._id || order.id,
        returnTarget.orderItemId,
        reason
      );

      setReturnTarget(null);
      await loadOrder();
    } catch (error) {
      setReturnError(
        error.response?.data?.message ||
          error.message ||
          "Unable to submit your return request."
      );
    } finally {
      setRequestingReturn(false);
    }
  };

  const handleSubmitReview = async (payload) => {
    if (!order || !reviewDialog || submittingReview) return;

    const { item, mode } = reviewDialog;

    setSubmittingReview(true);
    setReviewError("");

    try {
      if (mode === "edit") {
        await productService.updateReview(item.review._id, payload);
      } else {
        await productService.createReview(item.product?.slug, payload);
      }

      setReviewDialog(null);
      await loadOrder();
    } catch (error) {
      setReviewError(
        error.response?.data?.message ||
          error.message ||
          "Unable to save your review."
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async () => {
    if (!reviewDeleteTarget?.review?._id || deletingReview) return;

    setDeletingReview(true);

    try {
      await productService.deleteReview(reviewDeleteTarget.review._id);
      setReviewDeleteTarget(null);
      await loadOrder();
    } catch (error) {
      setReviewError(
        error.response?.data?.message ||
          error.message ||
          "Unable to delete your review."
      );
      setReviewDeleteTarget(null);
    } finally {
      setDeletingReview(false);
    }
  };

  const handleCancelReturn = async (returnId) => {
    if (!returnId || cancellingReturnId) return;

    setCancellingReturnId(returnId);
    setReturnError("");

    try {
      await orderService.cancelReturnRequest(returnId);
      await loadOrder();
    } catch (error) {
      setReturnError(
        error.response?.data?.message ||
          error.message ||
          "Unable to cancel this return request."
      );
    } finally {
      setCancellingReturnId("");
    }
  };

  return (
    <MainLayout>
      <main className="account-page">
        <div className="account-container">
          <AccountHeader
            title="Order Details"
            description="Review your order and delivery information."
            user={currentUser}
          />

          <div className="account-layout">
            <AccountSidebar />

            <section className="account-content">
              {loading ? (
                <div className="account-panel">
                  <h2>Loading Order Details</h2>
                  <p>Please wait while we retrieve your order.</p>
                </div>
              ) : loadError || !order ? (
                <div className="account-panel">
                  <h2>Order Not Found</h2>
                  <p>
                    {loadError ||
                      "This order is unavailable in your account."}
                  </p>

                  <Link
                    to="/account/orders"
                    className="account-primary-button"
                  >
                    <ArrowLeft size={17} />
                    Back to Orders
                  </Link>
                </div>
              ) : (
                <div className="account-panel order-details-panel">
                  <Link
                    to="/account/orders"
                    className="order-back-link"
                  >
                    <ArrowLeft size={16} />
                    Back to Orders
                  </Link>

                  <div className="order-details-heading">
                    <div>
                      <span>Order Reference</span>
                      <h2>{order.orderNumber}</h2>
                      <p>{formatOrderDate(order.createdAt)}</p>
                    </div>

                    <StatusBadge status={order.status} size="md" />
                  </div>

                  <OrderStatusTimeline order={order} />

                  {canCancel && (
                    <div className="order-cancellation">
                      <div>
                        <strong>
                          Need to cancel this order?
                        </strong>
                        <p>
                          You can cancel before the order is shipped.
                        </p>
                      </div>

                      <button
                        type="button"
                        className="order-cancel-button"
                        onClick={() => {
                          setCancelError("");
                          setShowCancelDialog(true);
                        }}
                      >
                        <XCircle size={17} />
                        Cancel Order
                      </button>
                    </div>
                  )}

                  {cancelError && (
                    <p className="checkout-error" role="alert">
                      {cancelError}
                    </p>
                  )}

                  <div className="order-details-section">
                    <h3>
                      <Package size={19} />
                      Ordered Products
                    </h3>

                    {(order.items || []).map((item, index) => (
                    <div
                      className="order-detail-product order-detail-product--returnable"
                      key={item._id || item.sku || index}
                    >
                      <div>
                        <strong>{getItemName(item)}</strong>
                        <span>
                          Quantity: {item.quantity}
                          {item.itemStatus &&
                            ` · ${getOrderStatusLabel(item.itemStatus)}`}
                        </span>

                        {Number(item.refundedAmount) > 0 && (
                          <span className="order-return-refunded">
                            <RotateCcw size={13} />
                            Refunded:{" "}
                            {formatOrderPrice(item.refundedAmount)}
                          </span>
                        )}

                        {item.hasPendingReturn && (
                          <span className="order-return-pending">
                            Return request under review
                          </span>
                        )}
                      </div>

                      <div className="order-detail-product__side">
                        <strong>
                          {formatOrderPrice(getItemLineTotal(item))}
                        </strong>

                        {item.canRequestReturn && (
                          <button
                            type="button"
                            className="order-return-button"
                            onClick={() => {
                              setReturnError("");
                              setReturnTarget({
                                orderItemId: item.orderItemId,
                                name: getItemName(item),
                                amount:
                                  getItemLineTotal(item) -
                                  Number(item.refundedAmount || 0),
                              });
                            }}
                          >
                            <RotateCcw size={14} />
                            Request Return
                          </button>
                        )}

                        {item.review ? (
                          <div className="order-review-block">
                            <span className="order-review-status">
                              <Star
                                size={13}
                                fill="currentColor"
                                aria-hidden="true"
                              />
                              {Number(item.review.rating).toFixed(1)} · Reviewed
                            </span>

                            <div className="order-review-actions">
                              <button
                                type="button"
                                className="order-review-button"
                                onClick={() => {
                                  setReviewError("");
                                  setReviewDialog({
                                    mode: "edit",
                                    item,
                                  });
                                }}
                              >
                                <Pencil size={13} />
                                Edit Review
                              </button>

                              <button
                                type="button"
                                className="order-review-button order-review-button--danger"
                                onClick={() =>
                                  setReviewDeleteTarget(item)
                                }
                              >
                                <Trash2 size={13} />
                                Delete
                              </button>
                            </div>
                          </div>
                        ) : item.canReview ? (
                          <button
                            type="button"
                            className="order-review-button"
                            onClick={() => {
                              setReviewError("");
                              setReviewDialog({
                                mode: "create",
                                item,
                              });
                            }}
                          >
                            <Star size={14} />
                            Write a Review
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  </div>

                  {returnError && (
                    <p className="checkout-error" role="alert">
                      {returnError}
                    </p>
                  )}

                  {returns.length > 0 && (
                    <div className="order-details-section">
                      <h3>
                        <RotateCcw size={19} />
                        Return Requests
                      </h3>

                      {returns.map((request) => (
                        <div
                          className="order-return-card"
                          key={request._id}
                        >
                          <div>
                            <strong>
                              {request.product?.name || "Product"}
                            </strong>
                            <span>
                              {request.orderNumber} ·{" "}
                              {getReturnStatusLabel(request.status)}
                            </span>
                            <p>{request.reason}</p>

                            {request.status === "refunded" && (
                              <p className="order-return-refunded">
                                Refunded{" "}
                                {formatOrderPrice(
                                  request.refundAmount
                                )}
                              </p>
                            )}

                            {request.decisionNote &&
                              request.status === "rejected" && (
                                <p>
                                  Note: {request.decisionNote}
                                </p>
                              )}
                          </div>

                          {request.status === "pending" && (
                            <button
                              type="button"
                              className="order-return-cancel"
                              onClick={() =>
                                handleCancelReturn(request._id)
                              }
                              disabled={
                                cancellingReturnId === request._id
                              }
                            >
                              {cancellingReturnId === request._id
                                ? "Cancelling..."
                                : "Cancel Request"}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="order-details-section">
                    <h3>
                      <MapPin size={19} />
                      Shipping Address
                    </h3>

                    <p>
                      {order.customer?.fullName}
                      <br />
                      {order.customer?.addressLine1}

                      {order.customer?.addressLine2 && (
                        <>
                          <br />
                          {order.customer.addressLine2}
                        </>
                      )}

                      <br />
                      {order.customer?.city},{" "}
                      {order.customer?.province}

                      {order.customer?.postalCode && (
                        <> - {order.customer.postalCode}</>
                      )}

                      <br />
                      {order.customer?.phone}
                    </p>
                  </div>

                  <div className="order-details-section">
                    <h3>
                      <CreditCard size={19} />
                      Payment Information
                    </h3>

                    <div className="order-detail-product">
                      <span>Payment Method</span>
                      <strong>
                        {order.paymentMethod === "cod"
                          ? "Cash on Delivery"
                          : "Online Payment"}
                      </strong>
                    </div>

                    <div className="order-detail-product">
                      <span>Payment Status</span>
                      <strong>
                        {getPaymentStatusLabel(order.paymentStatus)}
                      </strong>
                    </div>

                    <div className="order-detail-product">
                      <span>Product Subtotal</span>
                      <strong>
                        {formatOrderPrice(order.subtotal)}
                      </strong>
                    </div>

                    <div className="order-detail-product">
                      <span>Delivery Charges</span>
                      <strong>
                        {order.deliveryFee == null
                          ? "To be confirmed"
                          : formatOrderPrice(order.deliveryFee)}
                      </strong>
                    </div>

                    <div className="order-detail-total">
                      <span>Order Total</span>
                      <strong>
                        {formatOrderPrice(order.total)}
                      </strong>
                    </div>
                  </div>

                  <p className="order-details-note">
                    Your order information is retrieved securely
                    from NexaMart's backend.
                  </p>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      <CancelOrderDialog
        open={showCancelDialog}
        onClose={() => {
          if (!cancelling) {
            setShowCancelDialog(false);
          }
        }}
        onConfirm={handleCancelOrder}
        loading={cancelling}
      />

      <ReviewDialog
        key={
          reviewDialog
            ? `${reviewDialog.mode}-${reviewDialog.item.orderItemId}`
            : "order-review-closed"
        }
        open={Boolean(reviewDialog)}
        mode={reviewDialog?.mode || "create"}
        productName={
          reviewDialog ? getItemName(reviewDialog.item) : ""
        }
        eligibleItems={
          reviewDialog
            ? [
                {
                  orderItemId: reviewDialog.item.orderItemId,
                  orderNumber: order?.orderNumber || "",
                  deliveredAt: reviewDialog.item.deliveredAt,
                },
              ]
            : []
        }
        initialReview={
          reviewDialog?.mode === "edit"
            ? reviewDialog.item.review
            : null
        }
        loading={submittingReview}
        serverError={reviewError}
        onClearError={() => setReviewError("")}
        onClose={() => {
          if (!submittingReview) {
            setReviewDialog(null);
            setReviewError("");
          }
        }}
        onSubmit={handleSubmitReview}
      />

      <ConfirmDialog
        isOpen={Boolean(reviewDeleteTarget)}
        title="Delete your review?"
        description="This removes your rating and comment from the product page and updates the product rating."
        confirmLabel="Delete review"
        tone="danger"
        isSubmitting={deletingReview}
        onConfirm={handleDeleteReview}
        onClose={() => {
          if (!deletingReview) setReviewDeleteTarget(null);
        }}
      />

      <ReturnRequestDialog
        key={returnTarget?.orderItemId || "closed"}
        open={Boolean(returnTarget)}
        item={returnTarget}
        serverError={returnError}
        onClearError={() => setReturnError("")}
        onClose={() => {
          if (!requestingReturn) {
            setReturnTarget(null);
            setReturnError("");
          }
        }}
        onConfirm={handleRequestReturn}
        loading={requestingReturn}
      />
    </MainLayout>
  );
};

export default OrderDetailsPage;