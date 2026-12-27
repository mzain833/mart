
import "dotenv/config";

import mongoose from "mongoose";

import connectDatabase from "../config/database.js";
import Order from "../models/order/Order.model.js";
import OrderItem from "../models/order/OrderItem.model.js";
import Product from "../models/product/Product.model.js";
import Vendor from "../models/vendor/Vendor.Model.js";

const MIGRATION_NAME = "2026-12-legacy-order-item-backfill";
const BATCH_SIZE = Number(process.env.ORDER_ITEM_MIGRATION_BATCH_SIZE || 100);
const DRY_RUN = process.argv.includes("--dry-run");

const requireConfiguration = () => {
  if (process.env.LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE !== "true") {
    throw new Error(
      "Set LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE=true before running."
    );
  }

  if (!mongoose.isValidObjectId(process.env.LEGACY_VENDOR_ID)) {
    throw new Error("A valid LEGACY_VENDOR_ID is required.");
  }

  if (!Number.isSafeInteger(BATCH_SIZE) || BATCH_SIZE < 1 || BATCH_SIZE > 1000) {
    throw new Error("Batch size must be between 1 and 1000.");
  }
};

const getLegacyVendor = async () => {
  const vendor = await Vendor.findById(process.env.LEGACY_VENDOR_ID)
    .select("_id status commissionRate")
    .lean();

  if (!vendor) {
    throw new Error("Configured legacy vendor does not exist.");
  }

  if (vendor.status !== "approved") {
    throw new Error("Legacy vendor must be approved.");
  }

  if (Number(vendor.commissionRate?.toString()) !== 0) {
    throw new Error("Legacy vendor commission rate must be zero.");
  }

  return vendor;
};

const ensureUniqueIndex = async () => {
  await OrderItem.collection.createIndex(
    { orderId: 1, sourceLineKey: 1 },
    {
      unique: true,
      name: "unique_order_source_line",
    }
  );
};

const mapOrderHistory = (history = []) =>
  history
    .filter((entry) => entry?.status)
    .map((entry) => ({
      previousStatus: entry.previousStatus || null,
      status: entry.status,
      changedBy: entry.changedBy || null,
      reason: entry.note || "",
      changedAt: entry.timestamp || new Date(),
    }));

const getDeliveredAt = (history = []) => {
  const deliveredEntry = history.find(
    (entry) => entry.status === "delivered"
  );

  return deliveredEntry?.timestamp || null;
};

const buildOrderItemOperation = ({
  order,
  item,
  product,
  index,
  vendorId,
}) => {
  const status = order.status || "placed";

  const allowedStatuses = new Set([
    "placed",
    "confirmed",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
  ]);

  if (!allowedStatuses.has(status)) {
    throw new Error(
      `Order ${order._id} has unsupported status: ${status}`
    );
  }

  if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
    throw new Error(
      `Order ${order._id}, line ${index}: invalid quantity.`
    );
  }

  if (
    !Number.isFinite(item.unitPrice) ||
    item.unitPrice < 0 ||
    !Number.isFinite(item.lineTotal) ||
    item.lineTotal < 0
  ) {
    throw new Error(
      `Order ${order._id}, line ${index}: invalid price snapshot.`
    );
  }

  if (item.lineTotal !== item.unitPrice * item.quantity) {
    throw new Error(
      `Order ${order._id}, line ${index}: line total mismatch.`
    );
  }

  if (!product || String(product.vendorId) !== String(vendorId)) {
    throw new Error(
      `Order ${order._id}, line ${index}: product is missing or not assigned to the legacy vendor.`
    );
  }

  const productId = item.product?.productId;

  if (!productId || String(product._id) !== String(productId)) {
    throw new Error(
      `Order ${order._id}, line ${index}: product reference mismatch.`
    );
  }

  const sourceLineKey = `${order._id}:${index}`;

  return {
    updateOne: {
      filter: {
        orderId: order._id,
        sourceLineKey,
      },
      update: {
        $setOnInsert: {
          orderId: order._id,
          vendorId,
          productId: product._id,
          sku: item.product.sku,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discount: 0,
          commissionRate: mongoose.Types.Decimal128.fromString("0"),
          status,
          history: mapOrderHistory(order.statusHistory),
          sourceLineKey,
          deliveredAt: getDeliveredAt(order.statusHistory),
          createdAt: order.createdAt || new Date(),
          updatedAt: order.updatedAt || new Date(),
        },
      },
      upsert: true,
    },
  };
};

const migrateBatch = async (orders, vendorId, { dryRun = false } = {}) => {
  const productIds = [
    ...new Set(
      orders.flatMap((order) =>
        order.items.map((item) => String(item.product?.productId || ""))
      ).filter(Boolean)
    ),
  ];

  const products = await Product.find({
    _id: { $in: productIds },
  })
    .select("_id vendorId")
    .lean();

  const productMap = new Map(
    products.map((product) => [String(product._id), product])
  );

  const operations = [];

  for (const order of orders) {
    if (!Array.isArray(order.items) || order.items.length === 0) {
      throw new Error(`Order ${order._id} has no valid embedded items.`);
    }

    order.items.forEach((item, index) => {
      operations.push(
        buildOrderItemOperation({
          order,
          item,
          product: productMap.get(String(item.product?.productId)),
          index,
          vendorId,
        })
      );
    });
  }

  if (operations.length > 0 && !dryRun) {
    await OrderItem.bulkWrite(operations, {
      ordered: true,
      timestamps: false,
    });
  }

  return operations.length;
};

const reconcileMigration = async () => {
  const [expectedResult] = await Order.aggregate([
    {
      $project: {
        lineCount: { $size: { $ifNull: ["$items", []] } },
      },
    },
    {
      $group: {
        _id: null,
        totalLines: { $sum: "$lineCount" },
        totalOrders: { $sum: 1 },
      },
    },
  ]);

  const expectedLines = expectedResult?.totalLines || 0;
  const expectedOrders = expectedResult?.totalOrders || 0;

  const actualItems = await OrderItem.countDocuments();
  const actualOrders = await Order.countDocuments();

  if (actualOrders !== expectedOrders || actualItems !== expectedLines) {
    throw new Error(
      `Reconciliation failed: orders=${actualOrders}/${expectedOrders}, ` +
      `OrderItems=${actualItems}/${expectedLines}.`
    );
  }

  const mismatchedOrders = await Order.aggregate([
    {
      $project: {
        embeddedCount: { $size: { $ifNull: ["$items", []] } },
      },
    },
    {
      $lookup: {
        from: OrderItem.collection.name,
        localField: "_id",
        foreignField: "orderId",
        as: "orderItems",
      },
    },
    {
      $project: {
        embeddedCount: 1,
        separateCount: { $size: "$orderItems" },
      },
    },
    {
      $match: {
        $expr: { $ne: ["$embeddedCount", "$separateCount"] },
      },
    },
    { $limit: 1 },
  ]);

  if (mismatchedOrders.length > 0) {
    throw new Error(
      `Per-order reconciliation failed for order ${mismatchedOrders[0]._id}.`
    );
  }

  return {
    totalOrders: expectedOrders,
    expectedOrderItems: expectedLines,
    actualOrderItems: actualItems,
  };
};

const runMigration = async () => {
  requireConfiguration();

  await connectDatabase();

  const vendor = await getLegacyVendor();

  if (!DRY_RUN) {
    await ensureUniqueIndex();
  }

  console.log(`Migration: ${MIGRATION_NAME}`);
  console.log(`Legacy vendor: ${vendor._id}`);
  console.log(`Batch size: ${BATCH_SIZE}`);

  if (DRY_RUN) {
    console.log("Dry run: no database writes will be performed.");
  }

  let lastOrderId = null;
  let batchesCompleted = 0;
  let linesProcessed = 0;

  while (true) {
    const filter = lastOrderId
      ? { _id: { $gt: lastOrderId } }
      : {};

    const orders = await Order.find(filter)
      .select("_id items status statusHistory createdAt updatedAt")
      .sort({ _id: 1 })
      .limit(BATCH_SIZE)
      .lean();

    if (orders.length === 0) {
      break;
    }

    const processedLines = await migrateBatch(
      orders,
      vendor._id,
      { dryRun: DRY_RUN }
    );

    linesProcessed += processedLines;
    batchesCompleted += 1;
    lastOrderId = orders[orders.length - 1]._id;

    console.log(
      `Batch ${batchesCompleted}: ${orders.length} orders, ` +
      `${processedLines} lines ${DRY_RUN ? "validated" : "processed"}.`
    );
  }

  if (DRY_RUN) {
    const existingOrderItems = await OrderItem.countDocuments();

    console.log(
      JSON.stringify(
        {
          success: true,
          dryRun: true,
          noChangesMade: true,
          migration: MIGRATION_NAME,
          legacyVendorId: String(vendor._id),
          batchesCompleted,
          linesValidated: linesProcessed,
          existingOrderItems,
          reconciliationSkipped: "dry-run",
          completedAt: new Date().toISOString(),
        },
        null,
        2
      )
    );

    return;
  }

  const reconciliation = await reconcileMigration();

  console.log(
    JSON.stringify(
      {
        success: true,
        migration: MIGRATION_NAME,
        legacyVendorId: String(vendor._id),
        batchesCompleted,
        linesProcessed,
        reconciliation,
        completedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
};

try {
  await runMigration();
} catch (error) {
  console.error("Legacy OrderItem migration failed:", error);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
