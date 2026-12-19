import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Eye,
  EyeOff,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
} from "lucide-react";

import {
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Pagination,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import adminReviewService from "../services/adminReviewService";

import "./admin-reviews.css";

const STATUS_TABS = [
  ["all", "All reviews"],
  ["published", "Published"],
  ["hidden", "Hidden"],
];

const RATING_OPTIONS = [
  ["", "All ratings"],
  ["5", "5 stars"],
  ["4", "4 stars"],
  ["3", "3 stars"],
  ["2", "2 stars"],
  ["1", "1 star"],
];

const STATUS_LABELS = {
  published: "Published",
  hidden: "Hidden",
};

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "-" : formatOrderDate(date);
};

const AdminReviews = () => {
  const [reviews, setReviews] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [status, setStatus] = useState("all");
  const [rating, setRating] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [decision, setDecision] = useState(null);
  const [reason, setReason] = useState("");
  const [replyTarget, setReplyTarget] = useState(null);
  const [message, setMessage] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsLoading(true);
      setError("");

      try {
        const result = await adminReviewService.getReviews(
          {
            status: status === "all" ? undefined : status,
            rating: rating || undefined,
            search: search || undefined,
            page,
            limit: 12,
          },
          { signal: controller.signal }
        );

        if (controller.signal.aborted) return;

        setReviews(result?.reviews || []);
        setPagination(result?.pagination || null);
      } catch (requestError) {
        if (controller.signal.aborted) return;

        setError(
          getApiErrorMessage(
            requestError,
            "We couldn't load customer reviews."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    load();

    return () => controller.abort();
  }, [status, rating, search, page, refreshKey]);

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
  }, []);

  const changeStatus = (nextStatus) => {
    setStatus(nextStatus);
    setPage(1);
  };

  const changeRating = (event) => {
    setRating(event.target.value);
    setPage(1);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  const openDecision = (review) => {
    setDecision(review);
    setReason("");
  };

  const closeDecision = () => {
    if (actionLoading) return;
    setDecision(null);
    setReason("");
  };

  const openReply = (review) => {
    setReplyTarget(review);
    setMessage(review.adminReply?.message || "");
  };

  const closeReply = () => {
    if (actionLoading) return;
    setReplyTarget(null);
    setMessage("");
  };

  const handleDecision = async (event) => {
    event.preventDefault();

    if (!decision || actionLoading) return;

    const nextStatus =
      decision.status === "published" ? "hidden" : "published";
    const trimmedReason = reason.trim();

    if (trimmedReason.length > 500) return;

    setActionLoading(true);

    try {
      await adminReviewService.updateStatus(decision._id, {
        status: nextStatus,
        reason: trimmedReason,
      });

      toast.success(
        nextStatus === "hidden"
          ? "Review hidden from the storefront."
          : "Review published to the storefront."
      );

      setDecision(null);
      setReason("");
      refresh();
    } catch (requestError) {
      toast.error(
        getApiErrorMessage(
          requestError,
          "The review status could not be updated."
        )
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleReply = async (event) => {
    event.preventDefault();

    if (!replyTarget || actionLoading) return;

    const trimmedMessage = message.trim();

    if (trimmedMessage.length > 1000) return;

    setActionLoading(true);

    try {
      await adminReviewService.reply(
        replyTarget._id,
        trimmedMessage
      );

      toast.success(
        trimmedMessage
          ? "Official reply published with the review."
          : "Official reply removed."
      );

      setReplyTarget(null);
      setMessage("");
      refresh();
    } catch (requestError) {
      toast.error(
        getApiErrorMessage(
          requestError,
          "The reply could not be saved."
        )
      );
    } finally {
      setActionLoading(false);
    }
  };

  const total = pagination?.total ?? 0;

  return (
    <div className="nx-page admin-reviews">
      <PageHeader
        eyebrow="Community trust"
        title="Product reviews"
        subtitle="Moderate verified customer feedback, publish official responses and keep storefront ratings trustworthy."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      <aside className="admin-reviews__explainer">
        <span
          className="admin-reviews__explainer-icon"
          aria-hidden="true"
        >
          <ShieldCheck size={18} />
        </span>

        <div>
          <strong>
            Reviews publish instantly from delivered orders only
          </strong>
          <p>
            Hiding a review removes it from the storefront and recalculates
            the product rating immediately. Publishing restores it. Replies
            appear publicly beneath the review; clearing a reply removes it.
          </p>
        </div>
      </aside>

      <div className="admin-reviews__filters">
        <div
          className="admin-reviews__status-tabs"
          role="tablist"
          aria-label="Review status filter"
        >
          {STATUS_TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={status === value}
              className={`admin-reviews__tab ${
                status === value ? "is-active" : ""
              }`}
              onClick={() => changeStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="admin-reviews__tools">
          <select
            className="admin-reviews__select"
            value={rating}
            onChange={changeRating}
            aria-label="Filter reviews by rating"
          >
            {RATING_OPTIONS.map(([value, label]) => (
              <option key={value || "all"} value={value}>
                {label}
              </option>
            ))}
          </select>

          <form
            className="admin-reviews__search"
            onSubmit={submitSearch}
          >
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) =>
                setSearchInput(event.target.value)
              }
              placeholder="Search product, reviewer or order"
              aria-label="Search reviews"
            />
            <button
              type="submit"
              className="nx-btn nx-btn--primary nx-btn--sm"
            >
              Search
            </button>
          </form>
        </div>
      </div>

      {error ? (
        <ErrorState
          title="We couldn't load customer reviews"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section className="nx-card admin-reviews__panel">
          <header className="admin-reviews__panel-head">
            <div>
              <h2 className="nx-card__title">Customer feedback</h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading reviews."
                  : `${total} ${total === 1 ? "review" : "reviews"} in this view`}
              </p>
            </div>

            <span
              className="admin-reviews__panel-icon"
              aria-hidden="true"
            >
              <Star size={18} />
            </span>
          </header>

          {isLoading ? (
            <div
              className="admin-reviews__skeletons"
              aria-hidden="true"
            >
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton
                  key={index}
                  variant="rect"
                  height="56px"
                />
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No reviews found"
              description="When verified buyers review delivered products, their feedback will appear here for moderation."
            />
          ) : (
            <>
              <div className="nx-table-wrap">
                <table className="nx-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Reviewer</th>
                      <th>Rating</th>
                      <th>Review</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {reviews.map((review) => (
                      <tr key={review._id}>
                        <td>
                          <div className="admin-reviews__product">
                            {review.product?.image && (
                              <img
                                className="admin-reviews__thumb"
                                src={review.product.image}
                                alt=""
                                loading="lazy"
                              />
                            )}

                            <div>
                              <strong>
                                {review.product?.name || "Product"}
                              </strong>
                              <span className="admin-reviews__sub">
                                {review.product?.sku}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="admin-reviews__reviewer">
                          <strong>{review.reviewerName}</strong>
                          <span className="admin-reviews__sub">
                            Order {review.orderNumber}
                          </span>
                        </td>

                        <td>
                          <span className="admin-reviews__rating">
                            <Star
                              size={13}
                              fill="currentColor"
                              aria-hidden="true"
                            />
                            {Number(review.rating).toFixed(1)}
                          </span>
                        </td>

                        <td>
                          <div className="admin-reviews__content">
                            {review.title && (
                              <strong className="admin-reviews__title">
                                {review.title}
                              </strong>
                            )}

                            <p className="admin-reviews__comment">
                              {review.comment}
                            </p>

                            {review.adminReply?.message && (
                              <span className="admin-reviews__reply-note">
                                <MessageSquare
                                  size={11}
                                  aria-hidden="true"
                                />
                                Official reply
                              </span>
                            )}
                          </div>
                        </td>

                        <td>
                          <StatusBadge
                            status={review.status}
                            label={
                              STATUS_LABELS[review.status] || review.status
                            }
                            size="sm"
                          />
                        </td>

                        <td>{formatDate(review.createdAt)}</td>

                        <td>
                          <div className="admin-reviews__actions">
                            <button
                              type="button"
                              className={`nx-btn nx-btn--sm ${
                                review.status === "published"
                                  ? "nx-btn--danger"
                                  : "nx-btn--primary"
                              }`}
                              onClick={() => openDecision(review)}
                            >
                              {review.status === "published" ? (
                                <>
                                  <EyeOff size={14} aria-hidden="true" />
                                  Hide
                                </>
                              ) : (
                                <>
                                  <Eye size={14} aria-hidden="true" />
                                  Publish
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              className="nx-btn nx-btn--ghost nx-btn--sm"
                              onClick={() => openReply(review)}
                            >
                              <MessageSquare
                                size={14}
                                aria-hidden="true"
                              />
                              Reply
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pagination && pagination.pages > 1 && (
                <Pagination
                  pagination={pagination}
                  onChange={setPage}
                />
              )}
            </>
          )}
        </section>
      )}

      <Modal
        isOpen={Boolean(decision)}
        onClose={closeDecision}
        title={
          decision?.status === "published"
            ? "Hide review"
            : "Publish review"
        }
      >
        {decision && (
          <form
            className="admin-reviews__modal"
            onSubmit={handleDecision}
          >
            <p className="admin-reviews__modal-copy">
              {decision.status === "published"
                ? "Hide this review from the product page? It will be excluded from the product rating and review count until published again."
                : "Publish this review back to the product page? The product rating and review count will be recalculated immediately."}
            </p>

            <p className="admin-reviews__modal-quote">
              {decision.title
                ? `${decision.title} — `
                : ""}
              {decision.comment}
            </p>

            <label
              className="admin-reviews__label"
              htmlFor="admin-review-reason"
            >
              Moderation note{" "}
              <span className="admin-reviews__sub" style={{ display: "inline" }}>
                (optional, internal audit)
              </span>
            </label>

            <textarea
              id="admin-review-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Add a short note for the audit trail..."
              disabled={actionLoading}
            />

            <div className="admin-reviews__modal-actions">
              <button
                type="button"
                className="nx-btn nx-btn--ghost"
                onClick={closeDecision}
                disabled={actionLoading}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={`nx-btn ${
                  decision.status === "published"
                    ? "nx-btn--danger"
                    : "nx-btn--primary"
                }`}
                disabled={actionLoading}
              >
                {actionLoading
                  ? "Working..."
                  : decision.status === "published"
                    ? "Hide review"
                    : "Publish review"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(replyTarget)}
        onClose={closeReply}
        title="Official reply"
      >
        {replyTarget && (
          <form
            className="admin-reviews__modal"
            onSubmit={handleReply}
          >
            <p className="admin-reviews__modal-copy">
              Reply publicly as NexaMart on{" "}
              <strong>
                {replyTarget.product?.name || "this product"}
              </strong>
              . Leave the message empty to remove an existing reply.
            </p>

            <p className="admin-reviews__modal-quote">
              {replyTarget.title
                ? `${replyTarget.title} — `
                : ""}
              {replyTarget.comment}
            </p>

            <label
              className="admin-reviews__label"
              htmlFor="admin-review-reply"
            >
              Public reply
            </label>

            <textarea
              id="admin-review-reply"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Thank you for sharing your experience..."
              disabled={actionLoading}
            />

            <span className="admin-reviews__counter">
              {message.trim().length}/1000
            </span>

            <div className="admin-reviews__modal-actions">
              <button
                type="button"
                className="nx-btn nx-btn--ghost"
                onClick={closeReply}
                disabled={actionLoading}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="nx-btn nx-btn--primary"
                disabled={
                  actionLoading ||
                  (!message.trim() &&
                    !replyTarget.adminReply?.message)
                }
              >
                {actionLoading
                  ? "Saving..."
                  : message.trim()
                    ? "Save reply"
                    : "Remove reply"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default AdminReviews;
