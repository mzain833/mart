import { useState } from "react";
import { BadgeCheck } from "lucide-react";

import { Modal } from "../../../components/ui";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import { StarInput } from "./StarRating";

import "../reviews.css";

const MIN_COMMENT_LENGTH = 10;
const MAX_COMMENT_LENGTH = 1500;

function ReviewDialog({
  open,
  mode = "create",
  productName = "",
  eligibleItems = [],
  initialReview = null,
  loading = false,
  serverError = "",
  onClearError,
  onClose,
  onSubmit,
}) {
  const [rating, setRating] = useState(
    initialReview?.rating || 0
  );
  const [orderItemId, setOrderItemId] = useState(
    eligibleItems[0]?.orderItemId || ""
  );
  const [title, setTitle] = useState(
    initialReview?.title || ""
  );
  const [comment, setComment] = useState(
    initialReview?.comment || ""
  );
  const [formError, setFormError] = useState("");

  const isCreate = mode === "create";
  const needsOrderSelection =
    isCreate && eligibleItems.length > 1;
  const singleOrder = isCreate && eligibleItems.length === 1
    ? eligibleItems[0]
    : null;
  const trimmedComment = comment.trim();
  const canSubmit =
    !loading &&
    rating >= 1 &&
    rating <= 5 &&
    trimmedComment.length >= MIN_COMMENT_LENGTH &&
    (!isCreate ||
      eligibleItems.length === 0 ||
      Boolean(orderItemId));

  const handleClose = () => {
    if (loading) return;
    onClose?.();
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    if (rating < 1 || rating > 5) {
      setFormError("Please select a star rating.");
      return;
    }

    if (trimmedComment.length < MIN_COMMENT_LENGTH) {
      setFormError(
        `Please write at least ${MIN_COMMENT_LENGTH} characters.`
      );
      return;
    }

    if (
      isCreate &&
      eligibleItems.length > 0 &&
      !orderItemId
    ) {
      setFormError(
        "Please choose which purchase this review is for."
      );
      return;
    }

    setFormError("");
    onClearError?.();

    const payload = {
      rating,
      title: title.trim(),
      comment: trimmedComment,
    };

    if (isCreate && orderItemId) {
      payload.orderItemId = orderItemId;
    }

    onSubmit?.(payload);
  };

  return (
    <Modal
      isOpen={open}
      onClose={handleClose}
      title={isCreate ? "Write a review" : "Edit your review"}
      size="md"
    >
      <form
        className="review-dialog"
        onSubmit={handleSubmit}
        noValidate
      >
        <p className="review-dialog__intro">
          {productName ? (
            <>
              Sharing your experience for{" "}
              <strong>{productName}</strong>.
            </>
          ) : (
            "Share your experience with this product."
          )}
        </p>

        {needsOrderSelection && (
          <label className="review-dialog__field">
            <span>Which purchase is this review for?</span>
            <select
              value={orderItemId}
              onChange={(event) => {
                setOrderItemId(event.target.value);
                setFormError("");
                onClearError?.();
              }}
              disabled={loading}
            >
              {eligibleItems.map((item) => (
                <option
                  key={item.orderItemId}
                  value={item.orderItemId}
                >
                  Order {item.orderNumber}
                  {item.deliveredAt
                    ? ` · Delivered ${formatOrderDate(
                        item.deliveredAt
                      )}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        {singleOrder && (
          <div className="review-dialog__verified">
            <BadgeCheck size={15} aria-hidden="true" />
            Verified purchase · Order {singleOrder.orderNumber}
          </div>
        )}

        <div className="review-dialog__field">
          <span>Your rating</span>
          <StarInput
            value={rating}
            onChange={(value) => {
              setRating(value);
              setFormError("");
              onClearError?.();
            }}
            disabled={loading}
          />
        </div>

        <label className="review-dialog__field">
          <span>
            Headline{" "}
            <em className="review-dialog__optional">
              (optional)
            </em>
          </span>
          <input
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setFormError("");
              onClearError?.();
            }}
            placeholder="Summarize your experience"
            maxLength={100}
            disabled={loading}
          />
        </label>

        <label className="review-dialog__field">
          <span>Your review</span>
          <textarea
            value={comment}
            onChange={(event) => {
              setComment(event.target.value);
              setFormError("");
              onClearError?.();
            }}
            placeholder="What stood out about the quality, design or value?"
            rows={5}
            minLength={MIN_COMMENT_LENGTH}
            maxLength={MAX_COMMENT_LENGTH}
            disabled={loading}
            required
          />
          <small className="review-dialog__counter">
            {trimmedComment.length}/{MAX_COMMENT_LENGTH}
          </small>
        </label>

        {(formError || serverError) && (
          <p className="review-dialog__error" role="alert">
            {formError || serverError}
          </p>
        )}

        <div className="review-dialog__actions">
          <button
            type="button"
            className="review-dialog__cancel"
            onClick={handleClose}
            disabled={loading}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="review-dialog__submit"
            disabled={!canSubmit}
          >
            {loading
              ? "Saving..."
              : isCreate
                ? "Publish Review"
                : "Save Changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default ReviewDialog;
