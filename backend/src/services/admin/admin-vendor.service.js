import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import VendorPayout from "../../models/vendor/VendorPayout.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { roundMoney } from "../../utils/money.js";
import { parseOptionalDateRange } from "../../utils/dateRange.js";
import vendorLedgerService from "../vendor/vendor-ledger.service.js";
import vendorPayoutService from "../vendor/vendor-payout.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const VENDOR_STATUS_FILTERS = Object.freeze([
  "all",
  "pending",
  "approved",
  "rejected",
  "suspended",
]);

const assertObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid ${label}.`
    );
  }
};

const serializeCommissionRate = (value) =>
  value === null || value === undefined
    ? null
    : Number(value.toString());

const serializeAdminVendor = (vendor, balances) => {
  const plain = vendor?.toObject ? vendor.toObject() : { ...vendor };

  return {
    _id: plain._id,
    businessName: plain.businessName,
    slug: plain.slug,
    status: plain.status,
    commissionRate: serializeCommissionRate(plain.commissionRate),
    ownerId: plain.ownerId,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    balances,
  };
};

const normalizeVendorListQuery = (query = {}) => {
  const allowedFields = new Set([
    "status",
    "search",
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

  const status = query.status ?? "all";

  if (!VENDOR_STATUS_FILTERS.includes(status)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid vendor status filter."
    );
  }

  const search = query.search?.trim();

  if (search && search.length > 100) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Search query is too long."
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

  return { status, search, page, limit };
};

const getAdminVendors = async (query = {}) => {
  const { status, search, page, limit } =
    normalizeVendorListQuery(query);

  const filter = {};

  if (status !== "all") {
    filter.status = status;
  }

  if (search) {
    const regex = new RegExp(
      search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i"
    );

    filter.$or = [
      { businessName: regex },
      { slug: regex },
    ];
  }

  const skip = (page - 1) * limit;

  const [vendors, total] = await Promise.all([
    Vendor.find(filter)
      .select("_id businessName slug status commissionRate ownerId createdAt updatedAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Vendor.countDocuments(filter),
  ]);

  return {
    vendors: vendors.map((vendor) => ({
      _id: vendor._id,
      businessName: vendor.businessName,
      slug: vendor.slug,
      status: vendor.status,
      commissionRate: serializeCommissionRate(vendor.commissionRate),
      ownerId: vendor.ownerId,
      createdAt: vendor.createdAt,
      updatedAt: vendor.updatedAt,
    })),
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

const getAdminVendorById = async (vendorId) => {
  assertObjectId(vendorId, "vendor ID");

  const vendor = await Vendor.findById(vendorId)
    .select("_id businessName slug status commissionRate ownerId createdAt updatedAt")
    .lean();

  if (!vendor) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  const balances = await vendorLedgerService.getVendorBalances(vendorId);

  return serializeAdminVendor(vendor, balances);
};

const getAdminVendorLedger = async (vendorId, query = {}) => {
  assertObjectId(vendorId, "vendor ID");

  return vendorLedgerService.getVendorLedger(vendorId, query);
};

const recordAdminVendorPayout = async ({
  vendorId,
  amount,
  method,
  externalReference,
  note = "",
  idempotencyKey,
  recordedBy,
  requestId = "",
}) => {
  assertObjectId(vendorId, "vendor ID");
  assertObjectId(recordedBy, "admin identity");

  return vendorPayoutService.recordVendorPayout({
    vendorId,
    amount,
    method,
    externalReference,
    note,
    idempotencyKey,
    recordedBy,
    requestId,
  });
};

const normalizePayoutQuery = (query = {}) => {
  const allowedFields = new Set(["from", "to", "page", "limit"]);

  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Unsupported query parameter: ${field}.`
      );
    }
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

  return { page, limit, from, to };
};

const getAdminPayouts = async (query = {}) => {
  const { page, limit, from, to } = normalizePayoutQuery(query);
  const skip = (page - 1) * limit;

  const filter = {};

  if (from || to) {
    filter.recordedAt = {};

    if (from) filter.recordedAt.$gte = from;
    if (to) filter.recordedAt.$lte = to;
  }

  const [payouts, total] = await Promise.all([
    VendorPayout.find(filter)
      .sort({ recordedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    VendorPayout.countDocuments(filter),
  ]);

  const vendorIds = [
    ...new Set(payouts.map((payout) => String(payout.vendorId))),
  ];

  let vendors = [];

  if (vendorIds.length > 0) {
    vendors = await Vendor.find({
      _id: { $in: vendorIds },
    })
      .select("_id businessName slug")
      .lean();
  }

  const vendorById = new Map(
    vendors.map((vendor) => [String(vendor._id), vendor])
  );

  return {
    payouts: payouts.map((payout) => {
      const vendor = vendorById.get(String(payout.vendorId));

      return {
        _id: payout._id,
        vendorId: payout.vendorId,
        vendorName: vendor ? vendor.businessName : null,
        vendorSlug: vendor ? vendor.slug : null,
        amount: roundMoney(payout.amount),
        currency: payout.currency,
        method: payout.method,
        externalReference: payout.externalReference,
        note: payout.note || "",
        recordedBy: payout.recordedBy,
        recordedAt: payout.recordedAt,
        createdAt: payout.createdAt,
        allocationCount: Array.isArray(payout.allocations)
          ? payout.allocations.length
          : 0,
      };
    }),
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

const adminVendorService = {
  getAdminVendors,
  getAdminVendorById,
  getAdminVendorLedger,
  recordAdminVendorPayout,
  getAdminPayouts,
};

export default adminVendorService;

export {
  getAdminVendors,
  getAdminVendorById,
  getAdminVendorLedger,
  recordAdminVendorPayout,
  getAdminPayouts,
};
