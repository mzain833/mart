import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Pencil,
  PenLine,
  RefreshCw,
  Trash2,
} from "lucide-react";

import {
  ConfirmDialog,
  Skeleton,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { productService } from "../../products/services/productService";
import ReviewDialog from "./ReviewDialog";
import { StarRating } from "./StarRating";

import "../reviews.css";

const REVIEWS_PER_PAGE = 4;

const formatReviewDate = (value) => {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
};

const getInitials = (name = "") => {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return "V";

  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
};

function ProductReviews({
  slug,
  productName = "",
  onSummaryChange,
}) {
  const [summary, setSummary] = useState({
    average: 0,
    count: 0,
    distribution: [],
  });
  const [reviews, setReviews] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [viewer, setViewer] = useState({
    authenticated: false,
    canReview: false,
    eligibleItems: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("newest");
  const [ratingFilter, setRatingFilter] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const [dialog, setDialog] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReviews() {
      setIsLoading(true);
      setError("");

      try {
        const params = {
          page,
          limit: REVIEWS_PER_PAGE,
          sort,
        };

        if (ratingFilter > 0) {
          params.rating = ratingFilter;
        }

        const result = await productService.getProductReviews(
          slug,
          params,
          { signal: controller.signal }
        );

        if (controller.signal.aborted) return;

        const nextSummary = result?.summary || {
          average: 0,
          count: 0,
          distribution: [],
        };

        setSummary(nextSummary);
        setReviews(result?.reviews || []);
        setPagination(result?.pagination || null);
        setViewer(
          result?.viewer || {
            authenticated: false,
            canReview: false,
            eligibleItems: [],
          }
        );
        onSummaryChange?.(nextSummary);
      } catch (requestError) {
        if (controller.signal.aborted) return;

        setError(
          getApiErrorMessage(
            requestError,
            "Customer reviews could not be loaded right now."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    loadReviews();

    return () => controller.abort();
  }, [slug, page, sort, ratingFilter, refreshKey, onSummaryChange]);

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
  }, []);

  const openCreateDialog = () => {
    setSubmitError("");
    setDialog({ mode: "create", review: null });
  };

  const openEditDialog = (review) => {
    setSubmitError("");
    setDialog({ mode: "edit", review });
  };

  const closeDialog = () => {
    if (submitting) return;
    setDialog(null);
    setSubmitError("");
  };

  const handleSubmit = async (payload) => {
    if (!dialog || submitting) return;

    setSubmitting(true);
    setSubmitError("");

    try {
      if (dialog.mode === "edit") {
        await productService.updateReview(
          dialog.review._id,
          payload
        );
        toast.success("Your review has been updated.");
        refresh();
      } else {
        await productService.createReview(slug, payload);
        toast.success(
          "Thank you! Your verified review is now live."
        );
        setPage(1);
        setRatingFilter(0);
        setSort("newest");
        refresh();
      }

      setDialog(null);
    } catch (requestError) {
      setSubmitError(
        getApiErrorMessage(
          requestError,
          "Your review could not be saved. Please try again."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;

    setDeleting(true);

    try {
      await productService.deleteReview(deleteTarget._id);
      toast.success("Your review has been removed.");
      setDeleteTarget(null);
      refresh();
    } catch (requestError) {
      toast.error(
        getApiErrorMessage(
          requestError,
          "Your review could not be deleted. Please try again."
        )
      );
    } finally {
      setDeleting(false);
    }
  };

  const changeSort = (event) => {
    setSort(event.target.value);
    setPage(1);
  };

  const toggleRatingFilter = (star) => {
    setRatingFilter((current) =>
      current === star ? 0 : star
    );
    setPage(1);
  };

  const hasReviews = summary.count > 0;

  return (
    <section
      className="product-reviews"
      id="reviews"
      aria-labelledby="product-reviews-title"
    >
      <header className="product-reviews__header">
        <div>
          <span className="product-reviews__eyebrow">
            VERIFIED FEEDBACK
          </span>

          <h2 id="product-reviews-title">
            Customer Reviews
          </h2>

          <p>
            Authentic words from customers who received this
            product. Every review is tied to a delivered order.
          </p>
        </div>

        {viewer.canReview ? (
          <button
            type="button"
            className="product-reviews__write"
            onClick={openCreateDialog}
          >
            <PenLine size={16} aria-hidden="true" />
            Write a Review
          </button>
        ) : viewer.authenticated ? (
          <span className="product-reviews__notice">
            Reviews are open to verified buyers after delivery.
          </span>
        ) : (
          <Link
            to="/login"
            className="product-reviews__signin"
          >
            Sign in to review a purchase
          </Link>
        )}
      </header>

      <div className="product-reviews__overview">
        <div className="reviews-summary">
          <span className="reviews-summary__label">
            Overall rating
          </span>

          <strong className="reviews-summary__score">
            {hasReviews ? summary.average.toFixed(1) : "New"}
          </strong>

          <StarRating
            value={hasReviews ? summary.average : 0}
            size={18}
          />

          <span className="reviews-summary__count">
            {hasReviews
              ? `${summary.count} verified ${
                  summary.count === 1
                    ? "review"
                    : "reviews"
                }`
              : "No reviews yet"}
          </span>
        </div>

        <div
          className="reviews-distribution"
          aria-label="Rating distribution"
        >
          {(summary.distribution || []).map((item) => {
            const percentage =
              summary.count > 0
                ? Math.round(
                    (item.count / summary.count) * 100
                  )
                : 0;
            const isActive = ratingFilter === item.rating;

            return (
              <button
                key={item.rating}
                type="button"
                className={`reviews-distribution__row ${
                  isActive ? "is-active" : ""
                }`}
                onClick={() => toggleRatingFilter(item.rating)}
                aria-pressed={isActive}
                aria-label={`${item.rating} star reviews: ${item.count}`}
                disabled={item.count === 0 && !isActive}
              >
                <span className="reviews-distribution__star">
                  {item.rating} star
                </span>

                <span className="reviews-distribution__track">
                  <span
                    style={{ width: `${percentage}%` }}
                  />
                </span>

                <span className="reviews-distribution__count">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {(hasReviews || ratingFilter > 0 || sort !== "newest") && (
        <div className="product-reviews__toolbar">
          <div className="product-reviews__active-filters">
            {ratingFilter > 0 && (
              <button
                type="button"
                className="product-reviews__filter-chip"
                onClick={() => toggleRatingFilter(ratingFilter)}
              >
                {ratingFilter}-star reviews only
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>

          <label className="product-reviews__sort">
            <span>Sort by</span>

            <select
              value={sort}
              onChange={changeSort}
              aria-label="Sort reviews"
            >
              <option value="newest">Most recent</option>
              <option value="highest">Highest rated</option>
              <option value="lowest">Lowest rated</option>
            </select>
          </label>
        </div>
      )}

      {isLoading ? (
        <div
          className="product-reviews__skeletons"
          aria-label="Loading reviews"
        >
          {Array.from({ length: 2 }, (_, index) => (
            <Skeleton
              key={index}
              variant="rect"
              height="132px"
            />
          ))}
        </div>
      ) : error ? (
        <div
          className="product-reviews__error"
          role="alert"
        >
          <p>{error}</p>

          <button type="button" onClick={refresh}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <div className="product-reviews__empty">
          <span aria-hidden="true">
            <MessageSquare size={22} />
          </span>

          <h3>
            {ratingFilter > 0
              ? `No ${ratingFilter}-star reviews yet`
              : "Be the first to share your experience"}
          </h3>

          <p>
            {ratingFilter > 0
              ? "Try another star rating or view all reviews."
              : "Once your order is delivered, you can share a verified review from your order details."}
          </p>

          {ratingFilter > 0 && (
            <button
              type="button"
              className="product-reviews__clear"
              onClick={() => toggleRatingFilter(ratingFilter)}
            >
              View all reviews
            </button>
          )}
        </div>
      ) : (
        <div className="product-reviews__list">
          {reviews.map((review) => (
            <article
              className="review-card"
              key={review._id}
            >
              <header className="review-card__head">
                <span
                  className="review-card__avatar"
                  aria-hidden="true"
                >
                  {getInitials(review.reviewerName)}
                </span>

                <div className="review-card__author">
                  <strong>{review.reviewerName}</strong>

                  <span className="review-card__verified">
                    <BadgeCheck
                      size={14}
                      aria-hidden="true"
                    />
                    Verified Purchase
                  </span>
                </div>

                <time
                  className="review-card__date"
                  dateTime={review.createdAt}
                >
                  {formatReviewDate(review.createdAt)}
                </time>
              </header>

              <div className="review-card__rating">
                <StarRating
                  value={review.rating}
                  size={14}
                />

                {review.title && (
                  <strong>{review.title}</strong>
                )}
              </div>

              <p className="review-card__comment">
                {review.comment}
              </p>

              {review.adminReply?.message && (
                <div className="review-card__reply">
                  <strong>Response from NexaMart</strong>
                  <p>{review.adminReply.message}</p>
                </div>
              )}

              {review.isOwn && (
                <div className="review-card__actions">
                  <button
                    type="button"
                    onClick={() => openEditDialog(review)}
                  >
                    <Pencil size={13} aria-hidden="true" />
                    Edit
                  </button>

                  <button
                    type="button"
                    className="is-danger"
                    onClick={() => setDeleteTarget(review)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Delete
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {!isLoading &&
        !error &&
        pagination &&
        pagination.pages > 1 && (
          <nav
            className="product-reviews__pagination"
            aria-label="Reviews pagination"
          >
            <button
              type="button"
              onClick={() =>
                setPage((current) => Math.max(1, current - 1))
              }
              disabled={!pagination.hasPreviousPage}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Previous
            </button>

            <span>
              Page {pagination.page} of {pagination.pages}
            </span>

            <button
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={!pagination.hasNextPage}
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </nav>
        )}

      <ReviewDialog
        key={
          dialog
            ? `${dialog.mode}-${dialog.review?._id || "new"}`
            : "review-dialog-closed"
        }
        open={Boolean(dialog)}
        mode={dialog?.mode || "create"}
        productName={
          dialog?.review?.product?.name || productName
        }
        eligibleItems={viewer.eligibleItems || []}
        initialReview={dialog?.review || null}
        loading={submitting}
        serverError={submitError}
        onClearError={() => setSubmitError("")}
        onClose={closeDialog}
        onSubmit={handleSubmit}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete your review?"
        description="This removes your rating and comment from the product page and updates the product's rating."
        confirmLabel="Delete review"
        tone="danger"
        isSubmitting={deleting}
        onConfirm={handleDelete}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </section>
  );
}

export default ProductReviews;
