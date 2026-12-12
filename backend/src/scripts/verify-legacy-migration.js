
import "dotenv/config";

import mongoose from "mongoose";

import connectDatabase from "../config/database.js";
import Vendor from "../models/vendor/Vendor.Model.js";
import Product from "../models/product/Product.model.js";
import Order from "../models/order/Order.model.js";
import OrderItem from "../models/order/OrderItem.model.js";

const MIGRATION_NAME = "2026-12-legacy-migration-verification";

const LEGACY_VENDOR_ID = process.env.LEGACY_VENDOR_ID;

const BATCH_SIZE = Number.parseInt(
  process.env.MIGRATION_BATCH_SIZE || "200",
  10
);

const MONEY_TOLERANCE_CENTS = 0;

const report = {
  success: false,
  migration: MIGRATION_NAME,
  legacyVendorId: LEGACY_VENDOR_ID || null,
  ordersChecked: 0,
  expectedOrderItems: 0,
  actualOrderItems: 0,
  productsChecked: 0,
  legacyProductsChecked: 0,
  orphanOrderItems: 0,
  duplicateSourceLineGroups: 0,
  issues: [],
  completedAt: null,
};

const toId = (value) => {
  if (!value) return null;

  return value.toString().toLowerCase();
};

const toCents = (value) => {
  if (value === null || value === undefined) {
    return null;
  }

  const normalizedValue =
    typeof value === "object" &&
    typeof value.toString === "function"
      ? value.toString()
      : value;

  const amount = Number(normalizedValue);

  if (!Number.isFinite(amount)) {
    return null;
  }

  return Math.round((amount + Number.EPSILON) * 100);
};

const sameMoney = (left, right) => {
  const leftCents = toCents(left);
  const rightCents = toCents(right);

  return (
    leftCents !== null &&
    rightCents !== null &&
    Math.abs(leftCents - rightCents) <= MONEY_TOLERANCE_CENTS
  );
};

const addIssue = (code, details = {}) => {
  report.issues.push({
    code,
    ...details,
  });
};

const getProductId = (line) =>
  line?.product?.productId ?? line?.productId ?? null;

const getLineSku = (line) =>
  String(line?.product?.sku ?? line?.sku ?? "")
    .trim()
    .toUpperCase();

const getExpectedStatus = (order) =>
  order.status || "placed";

const getExpectedHistory = (order) =>
  (order.statusHistory || []).filter((entry) => entry?.status);

const getDeliveredAt = (history = []) => {
  const deliveredEntry = history.find(
    (entry) => entry.status === "delivered"
  );

  return deliveredEntry?.timestamp || null;
};

const compareHistory = (order, orderItem) => {
  const expectedHistory = getExpectedHistory(order);
  const actualHistory = orderItem.history || [];

  if (expectedHistory.length !== actualHistory.length) {
    return false;
  }

  return expectedHistory.every((expected, index) => {
    const actual = actualHistory[index];

    if (!actual) {
      return false;
    }

    const expectedTimestamp = expected.timestamp
      ? new Date(expected.timestamp).getTime()
      : null;

    const actualTimestamp = actual.changedAt
      ? new Date(actual.changedAt).getTime()
      : null;

    const timestampMatches =
      expectedTimestamp === null ||
      (
        Number.isFinite(expectedTimestamp) &&
        expectedTimestamp === actualTimestamp
      );

    return (
      expected.status === actual.status &&
      (expected.previousStatus ?? null) ===
        (actual.previousStatus ?? null) &&
      toId(expected.changedBy) === toId(actual.changedBy) &&
      String(expected.note || "") === String(actual.reason || "") &&
      timestampMatches
    );
  });
};

const verifyRequiredIndexes = async () => {
  const orderItemIndexes = await OrderItem.collection.indexes();

  const sourceLineIndex = orderItemIndexes.find(
    (index) =>
      index.name === "unique_order_source_line" &&
      index.unique === true &&
      index.key?.orderId === 1 &&
      index.key?.sourceLineKey === 1
  );

  if (!sourceLineIndex) {
    addIssue("ORDER_ITEM_UNIQUE_INDEX_MISSING", {
      expectedIndex: "unique_order_source_line",
    });
  }

  const productIndexes = await Product.collection.indexes();

  const vendorSkuIndex = productIndexes.find(
    (index) =>
      index.name === "vendor_sku_unique" &&
      index.unique === true &&
      index.key?.vendorId === 1 &&
      index.key?.sku === 1
  );

  if (!vendorSkuIndex) {
    addIssue("VENDOR_SKU_UNIQUE_INDEX_MISSING", {
      expectedIndex: "vendor_sku_unique",
    });
  }
};

const verifyProductOwnership = async (legacyVendorId) => {
  const [stats] = await Product.aggregate([
    {
      $facet: {
        total: [
          { $count: "count" },
        ],

        unassigned: [
          {
            $match: {
              $or: [
                { vendorId: { $exists: false } },
                { vendorId: null },
              ],
            },
          },
          { $count: "count" },
        ],

        invalidVendorReferences: [
          {
            $match: {
              vendorId: { $ne: null },
            },
          },
          {
            $lookup: {
              from: Vendor.collection.name,
              localField: "vendorId",
              foreignField: "_id",
              as: "vendor",
            },
          },
          {
            $match: {
              vendor: { $size: 0 },
            },
          },
          { $count: "count" },
        ],

        legacyProducts: [
          {
            $match: {
              vendorId: legacyVendorId,
            },
          },
          { $count: "count" },
        ],

        legacyProductsNotApproved: [
          {
            $match: {
              vendorId: legacyVendorId,
              approvalStatus: { $ne: "approved" },
            },
          },
          { $count: "count" },
        ],
      },
    },
  ]);

  const totalProducts = stats?.total?.[0]?.count || 0;
  const unassignedProducts = stats?.unassigned?.[0]?.count || 0;
  const invalidVendorReferences =
    stats?.invalidVendorReferences?.[0]?.count || 0;
  const legacyProducts = stats?.legacyProducts?.[0]?.count || 0;
  const legacyProductsNotApproved =
    stats?.legacyProductsNotApproved?.[0]?.count || 0;

  report.productsChecked = totalProducts;
  report.legacyProductsChecked = legacyProducts;

  if (unassignedProducts > 0) {
    addIssue("UNASSIGNED_PRODUCTS_EXIST", {
      count: unassignedProducts,
    });
  }

  if (invalidVendorReferences > 0) {
    addIssue("PRODUCT_VENDOR_REFERENCE_INVALID", {
      count: invalidVendorReferences,
    });
  }

  if (legacyProductsNotApproved > 0) {
    addIssue("LEGACY_PRODUCTS_NOT_APPROVED", {
      count: legacyProductsNotApproved,
    });
  }
};

const verifyDuplicateSourceLineKeys = async () => {
  const duplicates = await OrderItem.aggregate([
    {
      $group: {
        _id: {
          orderId: "$orderId",
          sourceLineKey: "$sourceLineKey",
        },
        count: { $sum: 1 },
      },
    },
    {
      $match: {
        $or: [
          { "_id.sourceLineKey": null },
          { "_id.sourceLineKey": "" },
          { count: { $gt: 1 } },
        ],
      },
    },
    {
      $limit: 100,
    },
  ]);

  report.duplicateSourceLineGroups = duplicates.length;

  for (const duplicate of duplicates) {
    addIssue("DUPLICATE_OR_INVALID_SOURCE_LINE_KEY", {
      orderId: toId(duplicate._id.orderId),
      sourceLineKey: duplicate._id.sourceLineKey,
      count: duplicate.count,
    });
  }
};

const verifyOrphanOrderItems = async () => {
  const [result] = await OrderItem.aggregate([
    {
      $lookup: {
        from: Order.collection.name,
        localField: "orderId",
        foreignField: "_id",
        as: "parentOrder",
      },
    },
    {
      $match: {
        parentOrder: { $size: 0 },
      },
    },
    {
      $count: "count",
    },
  ]);

  report.orphanOrderItems = result?.count || 0;

  if (report.orphanOrderItems > 0) {
    addIssue("ORPHAN_ORDER_ITEMS_EXIST", {
      count: report.orphanOrderItems,
    });
  }
};

const verifyBatch = async (orders, legacyVendorId) => {
  if (orders.length === 0) {
    return;
  }

  const orderIds = orders.map((order) => order._id);

  const orderItems = await OrderItem.find({
    orderId: { $in: orderIds },
  }).lean();

  const referencedProductIds = [
    ...new Set(
      [
        ...orders.flatMap((order) =>
          (order.items || [])
            .map(getProductId)
            .filter(Boolean)
            .map(toId)
        ),

        ...orderItems
          .map((item) => toId(item.productId))
          .filter(Boolean),
      ]
    ),
  ];

  const products = await Product.find({
    _id: {
      $in: referencedProductIds,
    },
  })
    .select("_id vendorId sku")
    .lean();

  const productById = new Map(
    products.map((product) => [
      toId(product._id),
      product,
    ])
  );

  const itemsByOrderId = new Map();

  for (const item of orderItems) {
    const orderId = toId(item.orderId);
    const existing = itemsByOrderId.get(orderId) || [];

    existing.push(item);
    itemsByOrderId.set(orderId, existing);
  }

  for (const order of orders) {
    const orderId = toId(order._id);
    const expectedLines = order.items || [];
    const actualLines = itemsByOrderId.get(orderId) || [];

    report.ordersChecked += 1;
    report.expectedOrderItems += expectedLines.length;

    if (expectedLines.length === 0) {
      addIssue("ORDER_HAS_NO_EMBEDDED_ITEMS", {
        orderId,
      });
    }

    if (expectedLines.length !== actualLines.length) {
      addIssue("ORDER_ITEM_COUNT_MISMATCH", {
        orderId,
        expected: expectedLines.length,
        actual: actualLines.length,
      });
    }

    const actualBySourceLineKey = new Map();

    for (const item of actualLines) {
      const sourceLineKey = item.sourceLineKey;

      if (
        typeof sourceLineKey !== "string" ||
        sourceLineKey.trim().length === 0
      ) {
        addIssue("MISSING_SOURCE_LINE_KEY", {
          orderId,
          orderItemId: toId(item._id),
        });

        continue;
      }

      if (actualBySourceLineKey.has(sourceLineKey)) {
        addIssue("DUPLICATE_SOURCE_LINE_KEY", {
          orderId,
          sourceLineKey,
        });

        continue;
      }

      actualBySourceLineKey.set(sourceLineKey, item);
    }

    let expectedSubtotalCents = 0;
    let subtotalIsValid = true;

    for (const [index, line] of expectedLines.entries()) {
      const expectedSourceLineKey = `${orderId}:${index}`;

      const item = actualBySourceLineKey.get(
        expectedSourceLineKey
      );

      const productId = getProductId(line);
      const product = productById.get(toId(productId));

      const quantity = Number(line.quantity);
      const unitPrice = Number(line.unitPrice);
      const lineTotalCents = toCents(line.lineTotal);

      if (!productId || !product) {
        addIssue("PARENT_LINE_PRODUCT_NOT_FOUND", {
          orderId,
          lineIndex: index,
          productId: toId(productId),
        });
      } else if (toId(product.vendorId) !== legacyVendorId) {
        addIssue("LEGACY_ORDER_PRODUCT_VENDOR_MISMATCH", {
          orderId,
          lineIndex: index,
          productId: toId(product._id),
          actualVendorId: toId(product.vendorId),
        });
      }

      if (
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0 ||
        lineTotalCents === null
      ) {
        subtotalIsValid = false;

        addIssue("INVALID_PARENT_LINE_SNAPSHOT", {
          orderId,
          lineIndex: index,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        });
      } else {
        const calculatedLineTotal = toCents(unitPrice * quantity);

        if (calculatedLineTotal !== lineTotalCents) {
          addIssue("PARENT_LINE_TOTAL_MISMATCH", {
            orderId,
            lineIndex: index,
            expected: calculatedLineTotal,
            actual: lineTotalCents,
          });
        }

        expectedSubtotalCents += lineTotalCents;
      }

      if (!item) {
        addIssue("ORDER_ITEM_LINE_MISSING", {
          orderId,
          lineIndex: index,
          sourceLineKey: expectedSourceLineKey,
        });

        continue;
      }

      if (toId(item.productId) !== toId(productId)) {
        addIssue("ORDER_ITEM_PRODUCT_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          expectedProductId: toId(productId),
          actualProductId: toId(item.productId),
        });
      }

      if (
        String(item.sku || "").trim().toUpperCase() !==
        getLineSku(line)
      ) {
        addIssue("ORDER_ITEM_SKU_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          expectedSku: getLineSku(line),
          actualSku: item.sku,
        });
      }

      if (product && item.sku !== product.sku) {
        addIssue("ORDER_ITEM_PRODUCT_SKU_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          productSku: product.sku,
          orderItemSku: item.sku,
        });
      }

      if (!sameMoney(item.quantity, quantity)) {
        addIssue("ORDER_ITEM_QUANTITY_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          expected: quantity,
          actual: item.quantity,
        });
      }

      if (!sameMoney(item.unitPrice, unitPrice)) {
        addIssue("ORDER_ITEM_UNIT_PRICE_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          expected: unitPrice,
          actual: item.unitPrice,
        });
      }

      if (toId(item.vendorId) !== legacyVendorId) {
        addIssue("ORDER_ITEM_VENDOR_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          expectedVendorId: legacyVendorId,
          actualVendorId: toId(item.vendorId),
        });
      }

      if (
        item.status !== getExpectedStatus(order)
      ) {
        addIssue("ORDER_ITEM_STATUS_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
          expected: getExpectedStatus(order),
          actual: item.status,
        });
      }

      if (!sameMoney(item.discount ?? 0, 0)) {
        addIssue("UNEXPECTED_HISTORICAL_DISCOUNT", {
          orderId,
          orderItemId: toId(item._id),
          discount: item.discount,
        });
      }

      if (!sameMoney(item.commissionRate, 0)) {
        addIssue("UNEXPECTED_HISTORICAL_COMMISSION", {
          orderId,
          orderItemId: toId(item._id),
          commissionRate:
            item.commissionRate?.toString?.() ??
            item.commissionRate,
        });
      }

      if (!compareHistory(order, item)) {
        addIssue("ORDER_ITEM_HISTORY_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
        });
      }

      const expectedDeliveredAt = getDeliveredAt(
        order.statusHistory || []
      );

      const expectedDeliveredAtTime = expectedDeliveredAt
        ? new Date(expectedDeliveredAt).getTime()
        : null;

      const actualDeliveredAtTime = item.deliveredAt
        ? new Date(item.deliveredAt).getTime()
        : null;

      if (expectedDeliveredAtTime !== actualDeliveredAtTime) {
        addIssue("ORDER_ITEM_DELIVERED_AT_MISMATCH", {
          orderId,
          orderItemId: toId(item._id),
        });
      }
    }

    if (subtotalIsValid) {
      const parentSubtotalCents = toCents(order.subtotal);

      if (
        parentSubtotalCents === null ||
        expectedSubtotalCents !== parentSubtotalCents
      ) {
        addIssue("ORDER_SUBTOTAL_MISMATCH", {
          orderId,
          embeddedLinesTotal: expectedSubtotalCents,
          parentSubtotal: parentSubtotalCents,
        });
      }
    }
  }
};

const run = async () => {
  if (
    process.env.LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE !==
    "true"
  ) {
    throw new Error(
      "Migration maintenance mode must be enabled before verification."
    );
  }

  if (!mongoose.isValidObjectId(LEGACY_VENDOR_ID)) {
    throw new Error(
      "A valid LEGACY_VENDOR_ID environment variable is required."
    );
  }

  if (
    !Number.isSafeInteger(BATCH_SIZE) ||
    BATCH_SIZE < 1 ||
    BATCH_SIZE > 1000
  ) {
    throw new Error(
      "MIGRATION_BATCH_SIZE must be between 1 and 1000."
    );
  }

  await connectDatabase();

  const legacyVendorId = new mongoose.Types.ObjectId(
    LEGACY_VENDOR_ID
  );

  const normalizedLegacyVendorId = toId(legacyVendorId);

  report.legacyVendorId = normalizedLegacyVendorId;

  const legacyVendor = await Vendor.findById(legacyVendorId)
    .select("_id status commissionRate")
    .lean();

  if (!legacyVendor) {
    throw new Error(
      "The configured legacy vendor does not exist."
    );
  }

  if (legacyVendor.status !== "approved") {
    addIssue("LEGACY_VENDOR_NOT_APPROVED", {
      status: legacyVendor.status,
    });
  }

  if (!sameMoney(legacyVendor.commissionRate, 0)) {
    addIssue("LEGACY_VENDOR_COMMISSION_NOT_ZERO", {
      commissionRate:
        legacyVendor.commissionRate?.toString?.() ??
        legacyVendor.commissionRate,
    });
  }

  await verifyRequiredIndexes();

  await verifyProductOwnership(legacyVendorId);

  await verifyDuplicateSourceLineKeys();

  await verifyOrphanOrderItems();

  report.actualOrderItems = await OrderItem.countDocuments();

  const totalOrders = await Order.countDocuments();

  const cursor = Order.find({})
    .select("_id items subtotal status statusHistory")
    .sort({ _id: 1 })
    .lean()
    .cursor({ batchSize: BATCH_SIZE });

  let batch = [];

  for await (const order of cursor) {
    batch.push(order);

    if (batch.length >= BATCH_SIZE) {
      await verifyBatch(batch, normalizedLegacyVendorId);
      batch = [];
    }
  }

  if (batch.length > 0) {
    await verifyBatch(batch, normalizedLegacyVendorId);
  }

  if (report.ordersChecked !== totalOrders) {
    addIssue("GLOBAL_ORDER_COUNT_MISMATCH", {
      expected: totalOrders,
      actual: report.ordersChecked,
    });
  }

  if (
    report.expectedOrderItems !== report.actualOrderItems
  ) {
    addIssue("GLOBAL_ORDER_ITEM_COUNT_MISMATCH", {
      expected: report.expectedOrderItems,
      actual: report.actualOrderItems,
    });
  }

  report.success = report.issues.length === 0;
  report.completedAt = new Date().toISOString();

  console.log(JSON.stringify(report, null, 2));

  if (!report.success) {
    process.exitCode = 1;
  }
};

try {
  await run();
} catch (error) {
  console.error(
    "Legacy migration verification failed:",
    error
  );

  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => {});
  }
}
