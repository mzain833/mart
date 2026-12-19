import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calculateReviewScore,
  formatReviewerName,
} from "../../src/services/review/review.service.js";
import {
  createReviewSchema,
  replyReviewSchema,
  updateReviewSchema,
  updateReviewStatusSchema,
} from "../../src/validators/review/review.validator.js";

const ORDER_ITEM_ID = "64b7f0c2a1b2c3d4e5f60718";

test("formatReviewerName exposes only the first name and last initial", () => {
  assert.equal(formatReviewerName("Ayesha Khan"), "Ayesha K.");
  assert.equal(
    formatReviewerName("  Muhammad   Ali   Raza "),
    "Muhammad R."
  );
  assert.equal(formatReviewerName("Ayesha"), "Ayesha");
  assert.equal(formatReviewerName(""), "Verified Buyer");
  assert.equal(formatReviewerName(null), "Verified Buyer");
});

test("calculateReviewScore rewards higher ratings and more reviews", () => {
  assert.equal(calculateReviewScore(5, 0), 0);
  assert.equal(calculateReviewScore(0, 0), 0);

  const oneFiveStar = calculateReviewScore(5, 1);
  const twentyHighRatings = calculateReviewScore(4.8, 20);
  const oneLowRating = calculateReviewScore(1, 1);

  assert.ok(oneFiveStar > 3.7 && oneFiveStar < 3.8);
  assert.ok(twentyHighRatings > oneFiveStar);
  assert.ok(oneFiveStar > oneLowRating);
  assert.ok(calculateReviewScore(5, 1) > 0);
  assert.ok(calculateReviewScore(1, 1) > 0);
});

test("createReviewSchema validates verified-purchase review payloads", () => {
  const parsed = createReviewSchema.parse({
    orderItemId: ORDER_ITEM_ID,
    rating: 5,
    title: "  Beautiful finish  ",
    comment: "  Arrived quickly and feels premium.  ",
  });

  assert.equal(parsed.rating, 5);
  assert.equal(parsed.title, "Beautiful finish");
  assert.equal(
    parsed.comment,
    "Arrived quickly and feels premium."
  );

  // Title is optional and defaults to an empty string.
  assert.equal(
    createReviewSchema.parse({
      orderItemId: ORDER_ITEM_ID,
      rating: 4,
      comment: "Great value for the price.",
    }).title,
    ""
  );

  for (const rating of [0, 6, 4.5, "5"]) {
    assert.equal(
      createReviewSchema.safeParse({
        orderItemId: ORDER_ITEM_ID,
        rating,
        comment: "Great value for the price.",
      }).success,
      false
    );
  }

  assert.equal(
    createReviewSchema.safeParse({
      orderItemId: ORDER_ITEM_ID,
      rating: 5,
      comment: "too short",
    }).success,
    false
  );

  // Extra fields and malformed order item references are rejected.
  assert.equal(
    createReviewSchema.safeParse({
      orderItemId: ORDER_ITEM_ID,
      rating: 5,
      comment: "Great value for the price.",
      status: "published",
    }).success,
    false
  );
  assert.equal(
    createReviewSchema.safeParse({
      orderItemId: "not-an-id",
      rating: 5,
      comment: "Great value for the price.",
    }).success,
    false
  );
});

test("updateReviewSchema requires at least one editable field", () => {
  assert.equal(
    updateReviewSchema.safeParse({ rating: 4 }).success,
    true
  );
  assert.equal(
    updateReviewSchema.safeParse({
      title: "",
      comment: "Updated review comment.",
    }).success,
    true
  );
  assert.equal(
    updateReviewSchema.safeParse({}).success,
    false
  );
  assert.equal(
    updateReviewSchema.safeParse({ rating: 5, status: "hidden" })
      .success,
    false
  );
});

test("admin review schemas enforce moderation fields", () => {
  assert.deepEqual(
    updateReviewStatusSchema.parse({ status: "hidden" }),
    { status: "hidden", reason: "" }
  );
  assert.equal(
    updateReviewStatusSchema.safeParse({ status: "pending" })
      .success,
    false
  );
  assert.equal(
    replyReviewSchema.safeParse({ message: "  Thank you!  " })
      .data.message,
    "Thank you!"
  );
  assert.equal(
    replyReviewSchema.safeParse({ message: "x".repeat(1001) })
      .success,
    false
  );
});
