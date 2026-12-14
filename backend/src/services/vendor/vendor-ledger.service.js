import mongoose from "mongoose";

import VendorLedger from "../../models/vendor/VendorLedger.model.js";
import VendorPayout from "../../models/vendor/VendorPayout.model.js";
import Order from "../../models/order/Order.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import {
  decimalToNumber,
  roundMoney,
} from "../../utils/money.js";
import {
  getCommissionAmount,
  getOrderItemLineTotal,
} from "../../utils/orderStatus.js";
import { parseOptionalDateRange } from "../../utils/dateRange.js";
import settlement, { getAvailableAt } from "../../config/settlement.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const assertObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid ${label}.`
    );
  }
};

const toObjectId = (value) =>
  value instanceof mongoose.Types.ObjectId
    ? value
    : new mongoose.Types.ObjectId(String(value));

const getSaleEventKey = (orderItemId) =>
  `${String(orderItemId)}:sale`;

const getReversalEventKey = (orderItemId, sequence) =>
  `${String(orderItemId)}:reversal:${sequence}`;

const serializeLedgerEntry = (entry, orderNumberById = new Map()) => {
  const plain = entry?.toObject ? entry.toObject() : { ...entry };

  return {
    _id: plain._id,
    vendorId: plain.vendorId,
    orderId: plain.orderId,
    orderNumber:
      orderNumberById.get(String(plain.orderId)) || null,
    orderItemId: plain.orderItemId,
    entryType: plain.entryType,
    currency: plain.currency,
    gross: roundMoney(plain.gross),
    commission: roundMoney(plain.commission),
    net: roundMoney(plain.net),
    commissionRate: decimalToNumber(plain.commissionRate),
    availableAt: plain.availableAt,
    description: plain.description || "",
    createdAt: plain.createdAt,
  };
};

/**
 * Writes the earnings entry for a delivered order item. Safe to call more than
 * once: the unique event key plus the status compare-and-set means only one
 * transaction can create the sale entry.
 */
const accrueDeliveredItem = async ({ orderItem, session }) => {
  const eventKey = getSaleEventKey(orderItem._id);

  const existing = await VendorLedger.findOne({
    eventKey,
  })
    .session(session || null)
    .lean();

  if (existing) return existing;

  const quantity = Number(orderItem.quantity) || 0;
  const unitPrice = Number(orderItem.unitPrice) || 0;
  const discount = Number(orderItem.discount) || 0;
  const commissionRate = decimalToNumber(orderItem.commissionRate);
  const gross = getOrderItemLineTotal({
    unitPrice,
    quantity,
    discount,
  });
  const commission = getCommissionAmount(gross, commissionRate);
  const net = roundMoney(gross - commission);

  const deliveredAt = orderItem.deliveredAt
    ? new Date(orderItem.deliveredAt)
    : new Date();

  const [entry] = await VendorLedger.create(
    [
      {
        vendorId: orderItem.vendorId,
        orderId: orderItem.orderId,
        orderItemId: orderItem._id,
        entryType: "sale",
        currency: settlement.currency,
        gross,
        commission,
        net,
        commissionRate: orderItem.commissionRate,
        availableAt: getAvailableAt(deliveredAt),
        eventKey,
        description: "Delivered item earnings.",
      },
    ],
    session ? { session } : undefined
  );

  return entry;
};

/**
 * Appends a negative ledger entry for a refunded portion of a delivered item.
 * Cancelled items never accrued a sale, so they return null without writing.
 */
const appendItemReversal = async ({
  orderItem,
  amount,
  reason = "",
  changedBy = null,
  session,
}) => {
  const normalizedAmount = roundMoney(amount);

  if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Reversal amount must be a positive number."
    );
  }

  const sale = await VendorLedger.findOne({
    orderItemId: orderItem._id,
    entryType: "sale",
  })
    .session(session || null)
    .lean();

  if (!sale) return null;

  const reversedEntries = await VendorLedger.countDocuments({
    orderItemId: orderItem._id,
    entryType: "reversal",
  }).session(session || null);

  const commissionRate = decimalToNumber(orderItem.commissionRate);
  const commission = getCommissionAmount(
    normalizedAmount,
    commissionRate
  );

  const [entry] = await VendorLedger.create(
    [
      {
        vendorId: orderItem.vendorId,
        orderId: orderItem.orderId,
        orderItemId: orderItem._id,
        entryType: "reversal",
        currency: sale.currency || settlement.currency,
        gross: -normalizedAmount,
        commission: -commission,
        net: roundMoney(-normalizedAmount + commission),
        commissionRate: orderItem.commissionRate,
        availableAt: new Date(),
        eventKey: getReversalEventKey(
          orderItem._id,
          reversedEntries + 1
        ),
        description: String(reason || "").trim() ||
          "Refund reversal.",
        createdBy:
          changedBy && mongoose.isValidObjectId(changedBy)
            ? changedBy
            : null,
      },
    ],
    session ? { session } : undefined
  );

  return entry;
};

const getVendorBalances = async (
  vendorId,
  { now = new Date(), session } = {}
) => {
  assertObjectId(vendorId, "vendor ID");

  const vendorObjectId = toObjectId(vendorId);

  const [totals] = await VendorLedger.aggregate([
    { $match: { vendorId: vendorObjectId } },
    {
      $group: {
        _id: null,
        gross: { $sum: "$gross" },
        commission: { $sum: "$commission" },
        netTotal: { $sum: "$net" },
        netAvailable: {
          $sum: {
            $cond: [
              { $lte: ["$availableAt", now] },
              "$net",
              0,
            ],
          },
        },
        netPending: {
          $sum: {
            $cond: [
              { $gt: ["$availableAt", now] },
              "$net",
              0,
            ],
          },
        },
        entryCount: { $sum: 1 },
      },
    },
  ]).session(session || null);

  const [payoutTotals] = await VendorPayout.aggregate([
    { $match: { vendorId: vendorObjectId } },
    {
      $group: {
        _id: null,
        paid: { $sum: "$amount" },
        payoutCount: { $sum: 1 },
      },
    },
  ]).session(session || null);

  const netAvailable = roundMoney(totals?.netAvailable || 0);
  const paid = roundMoney(payoutTotals?.paid || 0);

  return {
    accrued: roundMoney(totals?.netTotal || 0),
    pending: roundMoney(totals?.netPending || 0),
    available: roundMoney(netAvailable - paid),
    paid,
    gross: roundMoney(totals?.gross || 0),
    commission: roundMoney(totals?.commission || 0),
    net: roundMoney(totals?.netTotal || 0),
    entryCount: totals?.entryCount || 0,
    payoutCount: payoutTotals?.payoutCount || 0,
    currency: settlement.currency,
    returnWindowDays: settlement.returnWindowDays,
  };
};

const normalizeLedgerQuery = (query = {}) => {
  const allowedFields = new Set([
    "type",
    "from",
    "to",
    "page",
    "limit",
  ]);

  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Unsupported query parameter: ${field}.`
      );
    }
  }

  const type = query.type ?? "all";

  if (!["all", "sale", "reversal"].includes(type)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid ledger entry type filter."
    );
  }

  const parseInteger = (value, field, min, max) => {
    if (!/^\d+$/.test(String(value))) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `${field} must be an integer between ${min} and ${max}.`
      );
    }

    const parsed = Number(value);

    if (
      !Number.isSafeInteger(parsed) ||
      parsed < min ||
      parsed > max
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `${field} must be an integer between ${min} and ${max}.`
      );
    }

    return parsed;
  };

  const page =
    query.page === undefined
      ? DEFAULT_PAGE
      : parseInteger(query.page, "Page", 1, 1000000);

  const limit =
    query.limit === undefined
      ? DEFAULT_LIMIT
      : parseInteger(query.limit, "Limit", 1, MAX_LIMIT);

  const { from, to } = parseOptionalDateRange({
    from: query.from,
    to: query.to,
  });

  return { type, from, to, page, limit };
};

const getVendorLedger = async (vendorId, query = {}) => {
  assertObjectId(vendorId, "vendor ID");

  const { type, from, to, page, limit } =
    normalizeLedgerQuery(query);

  const filter = { vendorId: toObjectId(vendorId) };

  if (type !== "all") {
    filter.entryType = type;
  }

  if (from || to) {
    filter.createdAt = {};

    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }

  const skip = (page - 1) * limit;

  const [entries, total] = await Promise.all([
    VendorLedger.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    VendorLedger.countDocuments(filter),
  ]);

  const orderIds = [
    ...new Set(entries.map((entry) => String(entry.orderId))),
  ];

  const orders =
    orderIds.length === 0
      ? []
      : await Order.find({ _id: { $in: orderIds } })
          .select("_id orderNumber")
          .lean();

  const orderNumberById = new Map(
    orders.map((order) => [
      String(order._id),
      order.orderNumber,
    ])
  );

  return {
    entries: entries.map((entry) =>
      serializeLedgerEntry(entry, orderNumberById)
    ),
    balances: await getVendorBalances(vendorId),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

const vendorLedgerService = {
  accrueDeliveredItem,
  appendItemReversal,
  getVendorBalances,
  getVendorLedger,
  serializeLedgerEntry,
};

export default vendorLedgerService;

export {
  accrueDeliveredItem,
  appendItemReversal,
  getVendorBalances,
  getVendorLedger,
  serializeLedgerEntry,
};
