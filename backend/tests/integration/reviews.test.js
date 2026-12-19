import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import Product from "../../src/models/product/Product.model.js";
import ShippingZone from "../../src/models/shipping/ShippingZone.model.js";
import Order from "../../src/models/order/Order.model.js";
import OrderItem from "../../src/models/order/OrderItem.model.js";
import Review from "../../src/models/review/Review.model.js";
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import orderService from "../../src/services/order/order.service.js";
import adminOrderService from "../../src/services/admin/admin-order.service.js";
import productService from "../../src/services/product/product.service.js";
import reviewService, {
  calculateReviewScore,
} from "../../src/services/review/review.service.js";

const DATABASE_NAME = "nexamart_integration_test";
const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdUserIds = [];
const createdVendorIds = [];
const createdProductIds = [];
const createdOrderIds = [];
const createdShippingZoneIds = [];

const customerPayload = {
  fullName: "Review Test Customer",
  email: "",
  phone: "03001234567",
  addressLine1: "12 Review Avenue",
  addressLine2: "",
  city: "Review City",
  province: "Review Province",
  area: "Review Area",
  postalCode: "54000",
};

let customer;
let otherCustomer;
let admin;
let vendorOwner;
let vendor;
let shippingZone;

const createUser = async (role, label, fullName) => {
  const user = await User.create({
    fullName: fullName || `Review Test ${label}`,
    email: `reviews-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now() + Math.floor(Math.random() * 1000)).slice(-9)}`,
    password: "Integration-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);
  return user;
};

const createProduct = async (
  label,
  { category = "Review Integration Category", overrides = {} } = {}
) => {
  const product = await Product.create({
    sku: `RV-${label.slice(0, 8).toUpperCase()}-${new mongoose.Types.ObjectId()
      .toString()
      .slice(-8)
      .toUpperCase()}`,
    slug: `review-test-${label.toLowerCase()}-${new mongoose.Types.ObjectId()}`,
    vendorId: vendor._id,
    approvalStatus: "approved",
    name: `Review Test Product ${label}`,
    category,
    image: "https://cdn.example.com/products/review-test.jpg",
    price: 1000,
    description:
      "A product used by the verified reviews integration tests.",
    stock: 50,
    isActive: true,
    ...overrides,
  });

  createdProductIds.push(product._id);
  return product;
};

const createPaidOrder = async (
  orderCustomer,
  product,
  label,
  quantity = 1
) => {
  const result = await orderService.createOrder({
    customer: {
      ...customerPayload,
      fullName: orderCustomer.fullName,
      email: `review-order-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    },
    items: [
      {
        productId: product._id.toString(),
        sku: product.sku,
        quantity,
      },
    ],
    deliveryMethod: "standard",
    paymentMethod: "cod",
    userId: orderCustomer._id,
    idempotencyKey: `review-${label}-${new mongoose.Types.ObjectId()}`,
  });

  createdOrderIds.push(result.order._id);
  return result.order;
};

const deliverOrderItem = async (orderId, itemId) => {
  for (const status of [
    "confirmed",
    "processing",
    "shipped",
    "delivered",
  ]) {
    await adminOrderService.updateAdminOrderItemStatus({
      orderId,
      itemId,
      status,
      reason: `Test transition to ${status}.`,
      adminId: admin._id,
    });
  }
};

const createDeliveredReview = async ({
  product,
  user = customer,
  rating,
  title = "",
  comment,
  label,
}) => {
  const order = await createPaidOrder(
    user,
    product,
    label || `review-${rating}`
  );
  const orderItem = await OrderItem.findOne({
    orderId: order._id,
  });

  await deliverOrderItem(order._id, orderItem._id);

  const result = await reviewService.createReview({
    slug: product.slug,
    userId: user._id,
    orderItemId: orderItem._id,
    rating,
    title,
    comment,
  });

  return { order, orderItem, review: result.review };
};

const expectApiError = async (
  promise,
  statusCode,
  messagePattern
) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.statusCode, statusCode);

    if (messagePattern) {
      assert.match(error.message, messagePattern);
    }

    return true;
  });
};

before(async () => {
  assert.ok(
    integrationUri,
    "INTEGRATION_TEST_MONGODB_URI is required."
  );

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    DATABASE_NAME,
    "Unsafe database target. Review tests require the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(
    mongoose.connection.db.databaseName,
    DATABASE_NAME
  );

  [customer, otherCustomer, admin, vendorOwner] =
    await Promise.all([
      createUser("customer", "customer", "Ayesha Khan"),
      createUser(
        "customer",
        "other-customer",
        "Bilal Ahmed"
      ),
      createUser("admin", "admin", "Admin User"),
      createUser(
        "customer",
        "vendor-owner",
        "Vendor Owner"
      ),
    ]);

  vendor = await Vendor.create({
    businessName: "Review Test Store",
    slug: `review-test-store-${new mongoose.Types.ObjectId()}`,
    ownerId: vendorOwner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString(
      "0.10"
    ),
  });

  createdVendorIds.push(vendor._id);

  vendorOwner.role = "vendor";
  vendorOwner.vendorId = vendor._id;
  await vendorOwner.save();

  shippingZone = await ShippingZone.create({
    name: "Review Test Zone",
    city: customerPayload.city,
    province: customerPayload.province,
    area: customerPayload.area,
    deliveryFee: 50,
    isActive: true,
  });

  createdShippingZoneIds.push(shippingZone._id);
});

after(async () => {
  if (mongoose.connection.readyState === 0) return;

  const reviewIds = (
    await Review.find({
      productId: { $in: createdProductIds },
    })
      .select("_id")
      .lean()
  ).map((review) => review._id);

  if (reviewIds.length > 0) {
    await AuditEvent.deleteMany({
      entityType: "Review",
      entityId: { $in: reviewIds },
    });

    await Review.deleteMany({ _id: { $in: reviewIds } });
  }

  if (createdOrderIds.length > 0) {
    await OrderItem.deleteMany({
      orderId: { $in: createdOrderIds },
    });

    await Order.deleteMany({ _id: { $in: createdOrderIds } });
  }

  if (createdVendorIds.length > 0) {
    await VendorLedger.deleteMany({
      vendorId: { $in: createdVendorIds },
    });

    await VendorPayout.deleteMany({
      vendorId: { $in: createdVendorIds },
    });
  }

  if (createdProductIds.length > 0) {
    await Product.deleteMany({
      _id: { $in: createdProductIds },
    });
  }

  if (createdVendorIds.length > 0) {
    await Vendor.deleteMany({
      _id: { $in: createdVendorIds },
    });
  }

  if (createdShippingZoneIds.length > 0) {
    await ShippingZone.deleteMany({
      _id: { $in: createdShippingZoneIds },
    });
  }

  if (createdUserIds.length > 0) {
    await User.deleteMany({
      _id: { $in: createdUserIds },
    });
  }

  await mongoose.disconnect();
});

test("verified buyers can create, edit and delete a review while product stats stay in sync", async () => {
  const product = await createProduct("Verified");
  const order = await createPaidOrder(
    customer,
    product,
    "verified"
  );
  const orderItem = await OrderItem.findOne({
    orderId: order._id,
  });

  assert.ok(orderItem);

  // Undelivered items are rejected before any review record is created.
  await expectApiError(
    reviewService.createReview({
      slug: product.slug,
      userId: customer._id,
      orderItemId: orderItem._id,
      rating: 5,
      title: "Early review",
      comment: "Trying to review before delivery.",
    }),
    400,
    /delivered/i
  );

  await deliverOrderItem(order._id, orderItem._id);

  // Another account cannot review someone else's delivered item.
  await expectApiError(
    reviewService.createReview({
      slug: product.slug,
      userId: otherCustomer._id,
      orderItemId: orderItem._id,
      rating: 1,
      title: "Not mine",
      comment: "Attempting to review another customer order.",
    }),
    403,
    /verified buyers/i
  );

  // Mismatched product reference is rejected.
  const otherProduct = await createProduct("Mismatch");

  await expectApiError(
    reviewService.createReview({
      slug: otherProduct.slug,
      userId: customer._id,
      orderItemId: orderItem._id,
      rating: 5,
      title: "Wrong product",
      comment: "Reviewing a product that was not ordered.",
    }),
    404
  );

  // Order detail invites a review for the delivered line before it exists.
  const beforeReview = await orderService.getCustomerOrderById(
    order._id,
    customer._id
  );
  assert.equal(beforeReview.order.items[0].canReview, true);
  assert.equal(beforeReview.order.items[0].review, null);

  const created = await reviewService.createReview({
    slug: product.slug,
    userId: customer._id,
    orderItemId: orderItem._id,
    rating: 5,
    title: "  Beautifully crafted  ",
    comment:
      "  Arrived quickly and the quality feels genuinely premium.  ",
  });

  assert.equal(created.review.rating, 5);
  assert.equal(created.review.title, "Beautifully crafted");
  assert.equal(created.review.status, "published");
  assert.equal(created.review.orderNumber, order.orderNumber);

  const storedProduct = await Product.findById(product._id).lean();

  assert.equal(storedProduct.rating, 5);
  assert.equal(storedProduct.reviewCount, 1);
  assert.equal(
    storedProduct.reviewScore,
    calculateReviewScore(5, 1)
  );
  assert.ok(storedProduct.reviewStatsSyncedAt instanceof Date);

  // Duplicate reviews for the same order line are blocked.
  await expectApiError(
    reviewService.createReview({
      slug: product.slug,
      userId: customer._id,
      orderItemId: orderItem._id,
      rating: 4,
      title: "Second attempt",
      comment: "Trying to review the same purchase twice.",
    }),
    409,
    /already reviewed/i
  );

  const afterReview = await orderService.getCustomerOrderById(
    order._id,
    customer._id
  );
  assert.equal(afterReview.order.items[0].canReview, false);
  assert.equal(
    String(afterReview.order.items[0].review._id),
    String(created.review._id)
  );

  const publicList = await reviewService.getProductReviews({
    slug: product.slug,
    viewerId: customer._id,
  });

  assert.equal(publicList.summary.average, 5);
  assert.equal(publicList.summary.count, 1);
  assert.deepEqual(publicList.summary.distribution, [
    { rating: 5, count: 1 },
    { rating: 4, count: 0 },
    { rating: 3, count: 0 },
    { rating: 2, count: 0 },
    { rating: 1, count: 0 },
  ]);
  assert.equal(publicList.reviews.length, 1);
  assert.equal(publicList.reviews[0].reviewerName, "Ayesha K.");
  assert.equal(publicList.reviews[0].verifiedPurchase, true);
  assert.equal(publicList.reviews[0].isOwn, true);
  assert.equal(publicList.viewer.canReview, false);
  assert.equal(publicList.viewer.eligibleItems.length, 0);

  const anonymousView = await reviewService.getProductReviews({
    slug: product.slug,
  });

  assert.equal(anonymousView.reviews[0].isOwn, false);
  assert.equal(anonymousView.viewer.authenticated, false);

  // Only the author can edit or delete the review.
  await expectApiError(
    reviewService.updateReview({
      reviewId: created.review._id,
      userId: otherCustomer._id,
      rating: 1,
    }),
    404
  );

  const updated = await reviewService.updateReview({
    reviewId: created.review._id,
    userId: customer._id,
    rating: 4,
    comment: "Updated after a few days of use.",
  });

  assert.equal(updated.review.rating, 4);
  assert.equal(
    updated.review.comment,
    "Updated after a few days of use."
  );

  const updatedProduct = await Product.findById(
    product._id
  ).lean();

  assert.equal(updatedProduct.rating, 4);
  assert.equal(updatedProduct.reviewCount, 1);
  assert.equal(
    updatedProduct.reviewScore,
    calculateReviewScore(4, 1)
  );

  await expectApiError(
    reviewService.deleteReview({
      reviewId: created.review._id,
      userId: otherCustomer._id,
    }),
    404
  );

  const deleted = await reviewService.deleteReview({
    reviewId: created.review._id,
    userId: customer._id,
  });

  assert.equal(
    String(deleted.reviewId),
    String(created.review._id)
  );

  const afterDeleteProduct = await Product.findById(
    product._id
  ).lean();

  assert.equal(afterDeleteProduct.rating, 0);
  assert.equal(afterDeleteProduct.reviewCount, 0);
  assert.equal(afterDeleteProduct.reviewScore, 0);
});

test("public listing supports pagination and filters while admin moderation recalculates stats and audits changes", async () => {
  const product = await createProduct("Moderation");

  const fiveStar = await createDeliveredReview({
    product,
    rating: 5,
    title: "Excellent quality",
    comment: "The finish and packaging feel very premium.",
    label: "mod-five",
  });
  const fourStar = await createDeliveredReview({
    product,
    rating: 4,
    title: "Very good value",
    comment: "Works as described and delivery was smooth.",
    label: "mod-four",
  });
  const twoStar = await createDeliveredReview({
    product,
    rating: 2,
    title: "Not for me",
    comment: "The color looked different from the photos.",
    label: "mod-two",
  });

  const firstPage = await reviewService.getProductReviews({
    slug: product.slug,
    query: { page: 1, limit: 2, sort: "newest" },
  });

  assert.equal(firstPage.summary.count, 3);
  assert.equal(firstPage.summary.average, 3.67);
  assert.equal(firstPage.pagination.total, 3);
  assert.equal(firstPage.pagination.pages, 2);
  assert.equal(firstPage.pagination.hasNextPage, true);
  assert.equal(firstPage.reviews.length, 2);

  const secondPage = await reviewService.getProductReviews({
    slug: product.slug,
    query: { page: 2, limit: 2, sort: "newest" },
  });

  assert.equal(secondPage.reviews.length, 1);
  assert.equal(secondPage.pagination.hasNextPage, false);

  const highestRated = await reviewService.getProductReviews({
    slug: product.slug,
    query: { sort: "highest", limit: 10 },
  });

  assert.deepEqual(
    highestRated.reviews.map((review) => review.rating),
    [5, 4, 2]
  );

  const filtered = await reviewService.getProductReviews({
    slug: product.slug,
    query: { rating: 5, limit: 10 },
  });

  assert.equal(filtered.pagination.total, 1);
  assert.equal(filtered.reviews[0].rating, 5);
  // Summary always describes the whole product, not just the active filter.
  assert.equal(filtered.summary.count, 3);
  assert.equal(filtered.summary.average, 3.67);

  for (const query of [
    { sort: "random" },
    { rating: 6 },
    { page: 0 },
    { unexpected: "yes" },
  ]) {
    await expectApiError(
      reviewService.getProductReviews({
        slug: product.slug,
        query,
      }),
      400
    );
  }

  const adminList = await reviewService.listAdminReviews({
    productId: String(product._id),
  });

  assert.equal(adminList.pagination.total, 3);
  assert.equal(adminList.reviews.length, 3);

  const adminFiltered = await reviewService.listAdminReviews({
    productId: String(product._id),
    rating: 4,
    search: "Ayesha",
  });

  assert.equal(adminFiltered.pagination.total, 1);
  assert.equal(adminFiltered.reviews[0].rating, 4);
  assert.equal(
    adminFiltered.reviews[0].orderNumber,
    fourStar.order.orderNumber
  );

  // Hide the two-star review: public reads and aggregates exclude it.
  const hidden = await reviewService.updateReviewStatus({
    reviewId: twoStar.review._id,
    status: "hidden",
    adminId: admin._id,
    reason: "Off-topic feedback.",
    requestId: "review-test-request",
  });

  assert.equal(hidden.review.status, "hidden");

  const productAfterHide = await Product.findById(
    product._id
  ).lean();

  assert.equal(productAfterHide.reviewCount, 2);
  assert.equal(productAfterHide.rating, 4.5);
  assert.equal(
    productAfterHide.reviewScore,
    calculateReviewScore(4.5, 2)
  );

  const publicAfterHide =
    await reviewService.getProductReviews({
      slug: product.slug,
      query: { limit: 10 },
    });

  assert.equal(publicAfterHide.pagination.total, 2);
  assert.equal(publicAfterHide.summary.count, 2);
  assert.ok(
    publicAfterHide.reviews.every(
      (review) => review.rating !== 2
    )
  );

  const hideEvents = await AuditEvent.find({
    entityType: "Review",
    entityId: twoStar.review._id,
    action: "review.hidden",
  }).lean();

  assert.equal(hideEvents.length, 1);
  assert.equal(hideEvents[0].actorId.toString(), admin._id.toString());
  assert.equal(hideEvents[0].before.status, "published");
  assert.equal(hideEvents[0].after.status, "hidden");
  assert.equal(hideEvents[0].reason, "Off-topic feedback.");

  // Hiding again is idempotent and does not add another audit record.
  await reviewService.updateReviewStatus({
    reviewId: twoStar.review._id,
    status: "hidden",
    adminId: admin._id,
  });

  assert.equal(
    await AuditEvent.countDocuments({
      entityType: "Review",
      entityId: twoStar.review._id,
      action: "review.hidden",
    }),
    1
  );

  // Restoring the review brings it back into public stats.
  await reviewService.updateReviewStatus({
    reviewId: twoStar.review._id,
    status: "published",
    adminId: admin._id,
    reason: "Reviewed again and restored.",
  });

  const productAfterRestore = await Product.findById(
    product._id
  ).lean();

  assert.equal(productAfterRestore.reviewCount, 3);
  assert.equal(productAfterRestore.rating, 3.67);
  assert.equal(
    await AuditEvent.countDocuments({
      entityType: "Review",
      entityId: twoStar.review._id,
      action: "review.published",
    }),
    1
  );

  // Admin reply is public and can be removed later.
  const replied = await reviewService.replyToReview({
    reviewId: fiveStar.review._id,
    message: "Thank you for the kind words!",
    adminId: admin._id,
  });

  assert.equal(
    replied.review.adminReply.message,
    "Thank you for the kind words!"
  );

  const withReply = await reviewService.getProductReviews({
    slug: product.slug,
    query: { rating: 5 },
  });

  assert.equal(
    withReply.reviews[0].adminReply.message,
    "Thank you for the kind words!"
  );

  const removedReply = await reviewService.replyToReview({
    reviewId: fiveStar.review._id,
    message: "   ",
    adminId: admin._id,
  });

  assert.equal(removedReply.review.adminReply, null);

  // Deleted reviews also leave the aggregate and audit trail intact.
  await reviewService.deleteReview({
    reviewId: fourStar.review._id,
    userId: customer._id,
  });

  const productAfterDelete = await Product.findById(
    product._id
  ).lean();

  assert.equal(productAfterDelete.reviewCount, 2);
  assert.equal(productAfterDelete.rating, 3.5);
});

test("catalog ranking uses verified review score and ignores legacy seeded stars", async () => {
  const category = `Review Rank Category ${new mongoose.Types.ObjectId()}`;

  const strongProduct = await createProduct("RankStrong", {
    category,
  });
  const singleReviewProduct = await createProduct(
    "RankSingle",
    { category }
  );
  const legacySeededProduct = await createProduct(
    "RankLegacy",
    {
      category,
      overrides: { rating: 4.9, reviewCount: 250 },
    }
  );
  const unreviewedProduct = await createProduct("RankNew", {
    category,
  });

  await createDeliveredReview({
    product: strongProduct,
    rating: 5,
    comment: "A genuinely outstanding product.",
    label: "rank-strong-1",
  });
  await createDeliveredReview({
    product: strongProduct,
    rating: 5,
    comment: "Second purchase, still excellent.",
    label: "rank-strong-2",
  });
  await createDeliveredReview({
    product: singleReviewProduct,
    rating: 5,
    comment: "Loved it on the first try.",
    label: "rank-single-1",
  });

  const popular = await productService.getProducts({
    category,
    sort: "popular",
    limit: 100,
  });

  assert.equal(popular.products.length, 4);

  // Explicit ordering checks are clearer than an exact full-list assertion.
  const popularIds = popular.products.map((item) =>
    String(item._id)
  );

  assert.equal(popularIds[0], String(strongProduct._id));
  assert.equal(
    popularIds[1],
    String(singleReviewProduct._id)
  );
  assert.ok(
    popularIds.indexOf(String(singleReviewProduct._id)) <
      popularIds.indexOf(String(legacySeededProduct._id))
  );
  assert.ok(
    popularIds.indexOf(String(singleReviewProduct._id)) <
      popularIds.indexOf(String(unreviewedProduct._id))
  );

  const normalizedSeeded = popular.products.find(
    (item) =>
      String(item._id) === String(legacySeededProduct._id)
  );

  assert.equal(normalizedSeeded.rating, 0);
  assert.equal(normalizedSeeded.reviewCount, 0);
  assert.equal(normalizedSeeded.reviewScore, 0);

  const legacyDetail = await productService.getProductBySlug(
    legacySeededProduct.slug
  );

  assert.equal(legacyDetail.rating, 0);
  assert.equal(legacyDetail.reviewCount, 0);
  assert.equal(legacyDetail.reviewScore, 0);

  // The stored seed values are untouched but never exposed publicly.
  const rawLegacy = await Product.findById(
    legacySeededProduct._id
  ).lean();

  assert.equal(rawLegacy.rating, 4.9);
  assert.equal(rawLegacy.reviewCount, 250);
  assert.equal(rawLegacy.reviewStatsSyncedAt, null);

  const topRated = await productService.getProducts({
    category,
    sort: "rating",
    minRating: 4,
    limit: 100,
  });

  const topRatedIds = topRated.products.map((item) =>
    String(item._id)
  );

  assert.deepEqual(topRatedIds, [
    String(strongProduct._id),
    String(singleReviewProduct._id),
  ]);

  const lowRated = await productService.getProducts({
    category,
    sort: "popular",
    minRating: 4.5,
    limit: 100,
  });

  assert.deepEqual(
    lowRated.products.map((item) => String(item._id)),
    [
      String(strongProduct._id),
      String(singleReviewProduct._id),
    ]
  );

  for (const query of [
    { minRating: 6 },
    { minRating: "not-a-number" },
    { minRating: 4, unknownFilter: "value" },
  ]) {
    await expectApiError(
      productService.getProducts(query),
      400
    );
  }
});
