
import { randomUUID, createHash, createHmac } from "node:crypto";

import mongoose from "mongoose";

import Order from "../../models/order/Order.model.js";
import OrderItem from "../../models/order/OrderItem.model.js";
import Product from "../../models/product/Product.model.js";
import Vendor from "../../models/vendor/Vendor.Model.js";
import Category from "../../models/category/Category.model.js";
import shippingService from "../shipping/shipping.service.js";
import vendorNotificationService from "../vendor/vendor-notification.service.js";
import customerNotificationService from "../notification/customer-notification.service.js";

import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { CANCELLABLE_ORDER_ITEM_STATUSES } from "../../utils/orderStatus.js";
import {
  decryptGuestAccessToken,
  encryptGuestAccessToken,
  generateGuestAccessToken,
  hashGuestAccessToken,
} from "../../utils/guestOrderToken.js";
import {
  applyOrderItemStatus,
  assertOrderItemsComplete,
  recalculateParentOrder,
} from "./order-fulfillment.service.js";
import refundService from "./refund.service.js";
import reviewService from "../review/review.service.js";
import { roundMoney } from "../../utils/money.js";
import {
  normalizeCommissionRate,
  resolveCommissionRate,
} from "../../utils/commission.js";
import { getPlatformDefaultCommissionRate } from "../../config/commission.js";

const MAX_ORDER_QUANTITY = 100;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;
const IDEMPOTENCY_LOOKUP_ATTEMPTS = 6;

const generateOrderNumber = () =>
  `NEXA-${Date.now().toString().slice(-8)}-${randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase()}`;

const normalizeEmail = (email) =>
  String(email || "").trim().toLowerCase();

const sanitizeOrder = (order) => {
  if (!order) return null;

  const safeOrder = order.toObject
    ? order.toObject()
    : { ...order };

  delete safeOrder.guestAccessTokenHash;
  delete safeOrder.idempotencyScope;
  delete safeOrder.idempotencyKey;
  delete safeOrder.idempotencyRequestHash;
  delete safeOrder.guestAccessTokenEncrypted;

  return safeOrder;
};

const validateOrderId = (orderId) => {
  if (!mongoose.isValidObjectId(orderId)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Invalid order ID.");
  }
};

const normalizeOrderItems = (items) => {
  const normalizedItems = items.map((item) => {
    const productId =
      item.productId === undefined || item.productId === null
        ? null
        : String(item.productId).trim();

    const sku = String(item.sku || "").trim().toUpperCase();
    const quantity = Number(item.quantity);

    if (
      (productId && !mongoose.isValidObjectId(productId)) ||
      (!productId && !sku) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_ORDER_QUANTITY
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Invalid product information in your order."
      );
    }

    return { productId, sku, quantity };
  });

  if (normalizedItems.length > 50) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "An order cannot contain more than 50 products."
    );
  }

  return normalizedItems;
};

const createIdempotencyScope = ({ userId, customer }) => {
  if (userId) return `user:${userId.toString()}`;

  const guestIdentity = [
    normalizeEmail(customer.email),
    String(customer.phone || "").trim(),
  ].join("|");

  const guestHash = createHmac("sha256", process.env.JWT_SECRET)
    .update(guestIdentity)
    .digest("hex");

  return `guest:${guestHash}`;
};

const createRequestFingerprint = ({
  customer,
  items,
  deliveryMethod,
  paymentMethod,
}) => {
  const canonicalPayload = {
    customer: {
      fullName: String(customer.fullName || "").trim(),
      email: normalizeEmail(customer.email),
      phone: String(customer.phone || "").trim(),
      addressLine1: String(customer.addressLine1 || "").trim(),
      addressLine2: String(customer.addressLine2 || "").trim(),
      city: String(customer.city || "").trim(),
      province: String(customer.province || "").trim(),
      area: String(customer.area || "").trim(),
      postalCode: String(customer.postalCode || "").trim(),
    },
    items: items
      .map(({ productId, sku, quantity }) => ({
        productId: productId || null,
        sku: sku || "",
        quantity,
      }))
      .sort((a, b) =>
        `${a.productId || a.sku}`.localeCompare(
          `${b.productId || b.sku}`
        )
      ),
    deliveryMethod,
    paymentMethod,
  };

  return createHash("sha256")
    .update(JSON.stringify(canonicalPayload))
    .digest("hex");
};

const findExistingIdempotentOrder = async (scope, key) => {
  for (let attempt = 0; attempt < IDEMPOTENCY_LOOKUP_ATTEMPTS; attempt += 1) {
    const order = await Order.findOne({
      idempotencyScope: scope,
      idempotencyKey: key,
    })
      .select(
        "+idempotencyScope +idempotencyKey +idempotencyRequestHash +guestAccessTokenEncrypted"
      )
      .lean();

    if (order) return order;

    if (attempt < IDEMPOTENCY_LOOKUP_ATTEMPTS - 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  return null;
};

const resolveIdempotentReplay = async ({
  scope,
  key,
  requestHash,
}) => {
  const existingOrder = await findExistingIdempotentOrder(scope, key);

  if (!existingOrder) return null;

  if (existingOrder.idempotencyRequestHash !== requestHash) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "This Idempotency-Key has already been used with a different order request."
    );
  }

  const guestAccessToken = existingOrder.guestAccessTokenEncrypted
    ? decryptGuestAccessToken(existingOrder.guestAccessTokenEncrypted)
    : null;

  return {
    order: sanitizeOrder(existingOrder),
    guestAccessToken,
    replayed: true,
  };
};

const isIdempotencyDuplicateError = (error) =>
  error?.code === 11000 &&
  (
    error?.keyPattern?.idempotencyScope ||
    error?.message?.includes("unique_order_idempotency_scope_key")
  );

const resolveOrderProducts = async (normalizedItems, session) => {
  const lookupConditions = normalizedItems.map((item) =>
    item.productId ? { _id: item.productId } : { sku: item.sku }
  );

  const products = await Product.find({
    $or: lookupConditions,
    isActive: true,
    approvalStatus: "approved",
  }).session(session);

  const resolvedItems = [];
  const resolvedProductIds = new Set();

  for (const item of normalizedItems) {
    let product;

    if (item.productId) {
      product = products.find(
        (candidate) => candidate._id.toString() === item.productId
      );

      if (product && item.sku && product.sku !== item.sku) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          "Product information does not match."
        );
      }
    } else {
      const skuMatches = products.filter(
        (candidate) => candidate.sku === item.sku
      );

      if (skuMatches.length > 1) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `SKU ${item.sku} is ambiguous. Please refresh your cart.`
        );
      }

      product = skuMatches[0];
    }

    if (!product) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        "One or more products are unavailable or not approved."
      );
    }

    const productId = product._id.toString();

    if (resolvedProductIds.has(productId)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Duplicate products are not allowed in an order."
      );
    }

    if (!product.vendorId) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Product ${product.name} has not been assigned to a vendor.`
      );
    }

    resolvedProductIds.add(productId);
    resolvedItems.push({ ...item, product });
  }

  return resolvedItems;
};

const readValidatedRate = (value, errorMessage) => {
  if (value === null || value === undefined) return null;

  try {
    return normalizeCommissionRate(value);
  } catch {
    throw new ApiError(HTTP_STATUS.INTERNAL_SERVER_ERROR, errorMessage);
  }
};

const resolveApprovedVendors = async (resolvedItems, session) => {
  const vendorIds = [
    ...new Set(
      resolvedItems.map((item) => item.product.vendorId.toString())
    ),
  ];

  const categoryIds = [
    ...new Set(
      resolvedItems
        .map((item) => item.product.categoryId?.toString())
        .filter((categoryId) => categoryId && mongoose.isValidObjectId(categoryId))
    ),
  ];

  const [vendors, categories] = await Promise.all([
    Vendor.find({
      _id: { $in: vendorIds },
      status: "approved",
    }).session(session),
    categoryIds.length > 0
      ? Category.find({ _id: { $in: categoryIds } })
          .select("commissionRate")
          .session(session)
          .lean()
      : [],
  ]);

  const vendorMap = new Map(
    vendors.map((vendor) => [vendor._id.toString(), vendor])
  );
  const categoryMap = new Map(
    categories.map((category) => [
      category._id.toString(),
      category,
    ])
  );

  let platformDefaultRate;

  try {
    platformDefaultRate = getPlatformDefaultCommissionRate();
  } catch {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Platform commission configuration is invalid."
    );
  }

  for (const item of resolvedItems) {
    const vendor = vendorMap.get(item.product.vendorId.toString());

    if (!vendor) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `The vendor for ${item.product.name} is not approved.`
      );
    }

    const vendorRate = readValidatedRate(
      vendor.commissionRate,
      "Vendor commission configuration is invalid."
    );
    const category = item.product.categoryId
      ? categoryMap.get(item.product.categoryId.toString())
      : null;
    const categoryRate = readValidatedRate(
      category?.commissionRate ?? null,
      "Category commission configuration is invalid."
    );

    let resolved;

    try {
      resolved = resolveCommissionRate({
        vendorRate,
        categoryRate,
        platformDefaultRate,
      });
    } catch {
      throw new ApiError(
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        "Commission configuration is invalid."
      );
    }

    item.vendor = vendor;
    item.commissionRate = resolved.rate;
    item.commissionSource = resolved.source;
  }
};

const createOrder = async ({
  customer,
  items,
  deliveryMethod,
  paymentMethod,
  userId = null,
  idempotencyKey,
}) => {
  if (!customer || !Array.isArray(items) || items.length === 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Required order information is missing."
    );
  }

  if (
    typeof idempotencyKey !== "string" ||
    !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "A valid Idempotency-Key header is required."
    );
  }

  if (paymentMethod !== "cod") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Currently, only Cash on Delivery is available."
    );
  }

  if (deliveryMethod !== "standard") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Currently, only standard delivery is available."
    );
  }

  const normalizedItems = normalizeOrderItems(items);
  const scope = createIdempotencyScope({ userId, customer });
  const requestHash = createRequestFingerprint({
    customer,
    items: normalizedItems,
    deliveryMethod,
    paymentMethod,
  });

  const existingResult = await resolveIdempotentReplay({
    scope,
    key: idempotencyKey,
    requestHash,
  });

  if (existingResult) return existingResult;

  const guestAccessToken = userId ? null : generateGuestAccessToken();
  const guestAccessTokenHash = guestAccessToken
    ? hashGuestAccessToken(guestAccessToken)
    : null;
  const guestAccessTokenEncrypted = guestAccessToken
    ? encryptGuestAccessToken(guestAccessToken)
    : undefined;

  const session = await mongoose.startSession();

  let createdOrder;
  let createdVendorItems = [];

  try {
    await session.withTransaction(async () => {
      const shippingQuote = await shippingService.getShippingQuote(
        {
          city: customer.city,
          province: customer.province,
          area: customer.area,
        },
        { session }
      );

      if (
        !shippingQuote ||
        !Number.isFinite(Number(shippingQuote.deliveryFee)) ||
        Number(shippingQuote.deliveryFee) < 0
      ) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "A valid delivery quote is unavailable."
        );
      }

      const resolvedItems = await resolveOrderProducts(
        normalizedItems,
        session
      );

      await resolveApprovedVendors(resolvedItems, session);

      const orderItems = [];
      let subtotal = 0;

      for (const item of resolvedItems) {
        const { product, quantity } = item;

        if (product.stock < quantity) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Insufficient stock for ${product.name}.`
          );
        }

        const unitPrice = Number(product.price);
        const lineTotal = unitPrice * quantity;

        if (
          !Number.isFinite(unitPrice) ||
          unitPrice < 0 ||
          !Number.isFinite(lineTotal)
        ) {
          throw new ApiError(
            HTTP_STATUS.INTERNAL_SERVER_ERROR,
            "Invalid product pricing configuration."
          );
        }

        subtotal += lineTotal;

        orderItems.push({
          product: {
            productId: product._id,
            sku: product.sku,
            name: product.name,
            slug: product.slug,
            image: product.image,
          },
          quantity,
          unitPrice,
          lineTotal,
        });
      }

      if (!Number.isFinite(subtotal)) {
        throw new ApiError(
          HTTP_STATUS.INTERNAL_SERVER_ERROR,
          "Invalid order subtotal."
        );
      }

      for (const item of resolvedItems) {
        const stockUpdate = await Product.updateOne(
          {
            _id: item.product._id,
            isActive: true,
            approvalStatus: "approved",
            stock: { $gte: item.quantity },
          },
          { $inc: { stock: -item.quantity } },
          { session }
        );

        if (stockUpdate.modifiedCount !== 1) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Stock changed for ${item.product.name}. Please try again.`
          );
        }
      }

      const deliveryFee = Number(shippingQuote.deliveryFee);

      const orderData = {
        orderNumber: generateOrderNumber(),
        user: userId || null,
        guestAccessTokenHash,
        idempotencyScope: scope,
        idempotencyKey,
        idempotencyRequestHash: requestHash,
        guestAccessTokenEncrypted,
        customer: {
          fullName: customer.fullName.trim(),
          email: normalizeEmail(customer.email),
          phone: customer.phone.trim(),
          addressLine1: customer.addressLine1.trim(),
          addressLine2: customer.addressLine2?.trim() || "",
          city: customer.city.trim(),
          province: customer.province.trim(),
          area: customer.area.trim(),
          postalCode: customer.postalCode.trim(),
        },
        items: orderItems,
        subtotal,
        deliveryFee,
        shipping: shippingQuote,
        total: subtotal + deliveryFee,
        deliveryMethod,
        paymentMethod: "cod",
        paymentStatus: "pending",
        status: "placed",
        statusHistory: [
          {
            status: "placed",
            timestamp: new Date(),
            note: "Your order has been successfully placed.",
          },
        ],
      };

      const [order] = await Order.create([orderData], { session });

      const orderItemDocuments = resolvedItems.map((item, index) => ({
        orderId: order._id,
        vendorId: item.vendor._id,
        productId: item.product._id,
        sku: item.product.sku,
        quantity: item.quantity,
        unitPrice: Number(item.product.price),
        discount: 0,
        commissionRate: mongoose.Types.Decimal128.fromString(
          String(item.commissionRate)
        ),
        commissionSource: item.commissionSource,
        status: "placed",
        history: [
          {
            previousStatus: null,
            status: "placed",
            changedBy: null,
            reason: "Order successfully placed.",
            changedAt: order.createdAt || new Date(),
          },
        ],
        sourceLineKey: `${order._id.toString()}:${index}`,
      }));

      await OrderItem.insertMany(orderItemDocuments, {
        session,
        ordered: true,
      });

      createdOrder = order;
      createdVendorItems = orderItemDocuments.map((document, index) => ({
        vendorId: document.vendorId,
        name: orderData.items[index]?.product?.name || document.sku,
        sku: document.sku,
        quantity: document.quantity,
      }));
    });
  } catch (error) {
    if (isIdempotencyDuplicateError(error)) {
      const replay = await resolveIdempotentReplay({
        scope,
        key: idempotencyKey,
        requestHash,
      });

      if (replay) return replay;
    }

    throw error;
  } finally {
    await session.endSession();
  }

  void vendorNotificationService
    .notifyVendorNewOrder({
      order: createdOrder,
      orderItems: createdVendorItems,
    })
    .catch(() => {});

  void customerNotificationService
    .notifyOrderConfirmation({
      orderId: createdOrder._id,
      guestAccessToken,
    })
    .catch(() => {});

  return {
    order: sanitizeOrder(createdOrder),
    guestAccessToken,
    replayed: false,
  };
};

const getCustomerOrders = async (userId) =>
  Order.find({ user: userId })
    .sort({ createdAt: -1 })
    .lean();

const getCustomerOrderById = async (orderId, userId) => {
  validateOrderId(orderId);

  const order = await Order.findOne({
    _id: orderId,
    user: userId,
  }).lean();

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  const orderItems = await OrderItem.find({
    orderId: order._id,
  })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  const [returns, reviewsByOrderItem] = await Promise.all([
    refundService.getReturnsForOrder(order._id, {
      userId,
    }),
    reviewService.getReviewsForOrderItems({
      userId,
      orderItemIds: orderItems.map((item) => item._id),
    }),
  ]);

  const itemsBySourceLine = new Map(
    orderItems.map((orderItem) => [
      orderItem.sourceLineKey,
      orderItem,
    ])
  );

  const pendingItemIds = new Set(
    returns
      .filter((request) => request.status === "pending")
      .map((request) => String(request.orderItemId))
  );

  const items = order.items.map((line, index) => {
    const orderItem = itemsBySourceLine.get(
      `${order._id.toString()}:${index}`
    );

    if (!orderItem) return line;

    const remaining = refundService.getRemainingRefundable(
      orderItem
    );
    const hasPendingReturn = pendingItemIds.has(
      String(orderItem._id)
    );
    const existingReview =
      reviewsByOrderItem.get(String(orderItem._id)) || null;

    return {
      ...line,
      orderItemId: orderItem._id,
      itemStatus: orderItem.status,
      deliveredAt: orderItem.deliveredAt || null,
      cancelledAt: orderItem.cancelledAt || null,
      refundedAmount: roundMoney(
        orderItem.refundedAmount || 0
      ),
      refunds: (orderItem.refunds || []).map((refund) => ({
        amount: roundMoney(refund.amount),
        reason: refund.reason,
        refundedAt: refund.refundedAt,
      })),
      returnWindowEndsAt:
        refundService.getReturnWindowEndsAt(orderItem),
      hasPendingReturn,
      canRequestReturn:
        orderItem.status === "delivered" &&
        remaining > 0 &&
        !hasPendingReturn &&
        refundService.isReturnWindowOpen(orderItem),
      canReview:
        orderItem.status === "delivered" && !existingReview,
      review: existingReview,
    };
  });

  return {
    order: {
      ...sanitizeOrder(order),
      items,
    },
    returns,
  };
};

const getGuestOrderConfirmation = async (orderId, accessToken) => {
  validateOrderId(orderId);

  if (
    typeof accessToken !== "string" ||
    !/^[a-f\d]{64}$/i.test(accessToken)
  ) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Invalid order access credentials."
    );
  }

  const tokenHash = hashGuestAccessToken(accessToken);

  const order = await Order.findOne({
    _id: orderId,
    user: null,
    guestAccessTokenHash: tokenHash,
  })
    .select("+guestAccessTokenHash")
    .lean();

  if (!order) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Order not found or access denied."
    );
  }

  delete order.guestAccessTokenHash;
  return order;
};


const cancelOrder = async (orderId, userId, reason) => {
  validateOrderId(orderId);

  const normalizedReason = String(reason || "").trim();

  if (
    normalizedReason.length < 5 ||
    normalizedReason.length > 500
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Cancellation reason must contain 5 to 500 characters."
    );
  }

  const session = await mongoose.startSession();

  let cancelledOrder;
  let cancelledItems = [];

  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({
        _id: orderId,
        user: userId,
      }).session(session);

      if (!order) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Order not found."
        );
      }

      const cancellableStatuses = [
        "placed",
        "confirmed",
        "processing",
      ];

      if (!cancellableStatuses.includes(order.status)) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          "This order is no longer eligible for cancellation."
        );
      }

      const orderItems = await OrderItem.find({
        orderId: order._id,
      }).session(session);

      assertOrderItemsComplete(order, orderItems);

      const activeItems = orderItems.filter(
        (orderItem) => orderItem.status !== "cancelled"
      );

      if (activeItems.length === 0) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          "This order is no longer eligible for cancellation."
        );
      }

      // Whole-order cancellation must be atomic: every remaining item has to
      // be in a cancellable state. Individually shipped items can no longer
      // be recalled, so the request is rejected without partial changes.
      if (
        activeItems.some(
          (orderItem) =>
            !CANCELLABLE_ORDER_ITEM_STATUSES.includes(
              orderItem.status
            )
        )
      ) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          "This order contains items that can no longer be cancelled."
        );
      }

      for (const orderItem of activeItems) {
        const cancelledItem = await applyOrderItemStatus({
          orderId: order._id,
          orderItem,
          nextStatus: "cancelled",
          changedBy: userId,
          reason: normalizedReason,
          session,
        });

        cancelledItems.push(cancelledItem);
      }

      cancelledOrder = await recalculateParentOrder({
        orderId: order._id,
        changedBy: userId,
        reason: normalizedReason,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  void customerNotificationService
    .notifyOrderCancelled({
      orderId: cancelledOrder._id,
      items: cancelledItems,
      reason: normalizedReason,
      wholeOrder: true,
    })
    .catch(() => {});

  return sanitizeOrder(cancelledOrder);
};

const orderService = {
  createOrder,
  getCustomerOrders,
  getCustomerOrderById,
  getGuestOrderConfirmation,
  cancelOrder,
};

export default orderService;
