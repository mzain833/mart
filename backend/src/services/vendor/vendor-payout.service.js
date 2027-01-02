import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import VendorPayout, {
  VENDOR_PAYOUT_METHODS,
} from "../../models/vendor/VendorPayout.model.js";
import VendorLedger from "../../models/vendor/VendorLedger.model.js";
import AuditEvent from "../../models/audit/AuditEvent.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { roundMoney } from "../../utils/money.js";
import { parseOptionalDateRange } from "../../utils/dateRange.js";
import {
  createRequestFingerprint,
  isValidIdempotencyKey,
} from "../../utils/idempotency.js";
import settlement from "../../config/settlement.js";
import vendorLedgerService from "./vendor-ledger.service.js";
import vendorNotificationService from "./vendor-notification.service.js";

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

const serializePayout = (payout) => {
  const plain = payout?.toObject ? payout.toObject() : { ...payout };

  return {
    _id: plain._id,
    vendorId: plain.vendorId,
    amount: roundMoney(plain.amount),
    currency: plain.currency,
    method: plain.method,
    externalReference: plain.externalReference,
    note: plain.note || "",
    recordedBy: plain.recordedBy,
    recordedAt: plain.recordedAt,
    createdAt: plain.createdAt,
    allocationCount: Array.isArray(plain.allocations)
      ? plain.allocations.length
      : 0,
  };
};

const getPayoutRequestHash = ({
  vendorId,
  amount,
  method,
  externalReference,
  note,
}) =>
  createRequestFingerprint({
    vendorId: String(vendorId),
    amount: roundMoney(amount),
    method,
    externalReference: String(externalReference || "")
      .trim(),
    note: String(note || "").trim(),
  });

/**
 * Records a payout that was already paid outside the platform.
 *
 * The payout can never exceed the vendor's available balance, allocations are
 * taken FIFO from the oldest available ledger entries, and each ledger entry
 * can be allocated at most once thanks to a unique index. Repeating the same
 * idempotency key with the same payload returns the original payout.
 */
const recordVendorPayout = async ({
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

  const normalizedAmount = roundMoney(amount);
  const normalizedReference = String(
    externalReference || ""
  ).trim();
  const normalizedNote = String(note || "").trim();
  const normalizedMethod = String(method || "").trim();

  if (
    !Number.isFinite(normalizedAmount) ||
    normalizedAmount <= 0 ||
    normalizedAmount > 1000000000
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Payout amount must be a positive amount within the supported range."
    );
  }

  if (!VENDOR_PAYOUT_METHODS.includes(normalizedMethod)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid payout method."
    );
  }

  if (
    normalizedReference.length < 3 ||
    normalizedReference.length > 120
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Payout reference must contain 3 to 120 characters."
    );
  }

  if (normalizedNote.length > 500) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Payout note cannot exceed 500 characters."
    );
  }

  if (!isValidIdempotencyKey(idempotencyKey)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "A valid Idempotency-Key header is required for payouts."
    );
  }

  const requestHash = getPayoutRequestHash({
    vendorId,
    amount: normalizedAmount,
    method: normalizedMethod,
    externalReference: normalizedReference,
    note: normalizedNote,
  });

  const session = await mongoose.startSession();

  let result;

  try {
    result = await session.withTransaction(async () => {
      const vendor = await Vendor.findById(vendorId)
        .select("_id businessName status +payoutAccount")
        .session(session)
        .lean();

      if (!vendor) {
        throw new ApiError(
          HTTP_STATUS.NOT_FOUND,
          "Vendor not found."
        );
      }

      const existingPayout = await VendorPayout.findOne({
        vendorId,
        idempotencyKey,
      }).session(session);

      if (existingPayout) {
        if (existingPayout.requestHash !== requestHash) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            "This Idempotency-Key has already been used with a different payout request."
          );
        }

        return { payout: existingPayout, replayed: true };
      }

      if (vendor.payoutAccount?.verificationStatus !== "verified") {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "Payout account must be verified before a payout can be recorded."
        );
      }

      const now = new Date();
      const balances = await vendorLedgerService.getVendorBalances(
        vendorId,
        { now, session }
      );

      if (normalizedAmount > balances.available) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Payout exceeds the available balance of ${balances.available.toFixed(2)} ${balances.currency}.`
        );
      }

      const allocatedEntryIds = await VendorPayout.distinct(
        "allocations.ledgerEntryId",
        { vendorId }
      ).session(session);

      const candidates = await VendorLedger.find({
        vendorId,
        entryType: "sale",
        availableAt: { $lte: now },
        net: { $gt: 0 },
        _id: { $nin: allocatedEntryIds },
      })
        .sort({ availableAt: 1, createdAt: 1, _id: 1 })
        .session(session);

      const allocations = [];
      let remaining = normalizedAmount;

      for (const entry of candidates) {
        if (remaining <= 0) break;

        const entryNet = roundMoney(entry.net);

        if (entryNet <= 0) continue;

        const allocatedAmount = roundMoney(
          Math.min(remaining, entryNet)
        );

        allocations.push({
          ledgerEntryId: entry._id,
          amount: allocatedAmount,
        });

        remaining = roundMoney(remaining - allocatedAmount);
      }

      if (remaining > 0) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "Payout could not be allocated against settled earnings. Refresh the vendor balance and try again."
        );
      }

      const [payout] = await VendorPayout.create(
        [
          {
            vendorId,
            amount: normalizedAmount,
            currency: balances.currency || settlement.currency,
            method: normalizedMethod,
            externalReference: normalizedReference,
            allocations,
            note: normalizedNote,
            recordedBy,
            recordedAt: now,
            idempotencyKey,
            requestHash,
          },
        ],
        { session }
      );

      await AuditEvent.create(
        [
          {
            actorId: recordedBy,
            action: "vendor.payout.recorded",
            entityType: "VendorPayout",
            entityId: payout._id,
            before: null,
            after: {
              vendorId,
              amount: normalizedAmount,
              method: normalizedMethod,
              externalReference: normalizedReference,
            },
            reason: normalizedNote,
            requestId,
          },
        ],
        { session }
      );

      return { payout, replayed: false };
    });
  } catch (error) {
    if (
      error?.code === 11000 &&
      (error?.keyPattern?.idempotencyKey ||
        error?.message?.includes(
          "unique_vendor_payout_idempotency_key"
        ))
    ) {
      const existingPayout = await VendorPayout.findOne({
        vendorId,
        idempotencyKey,
      });

      if (existingPayout) {
        if (existingPayout.requestHash !== requestHash) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            "This Idempotency-Key has already been used with a different payout request."
          );
        }

        return {
          payout: serializePayout(existingPayout),
          balances: await vendorLedgerService.getVendorBalances(
            vendorId
          ),
          replayed: true,
          duplicateReference: null,
        };
      }
    }

    if (
      error?.code === 11000 &&
      (error?.keyPattern?.["allocations.ledgerEntryId"] ||
        error?.message?.includes(
          "unique_payout_ledger_allocation"
        ))
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        "Another payout settled the same earnings. Refresh the vendor balance and try again."
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }

  const balances = await vendorLedgerService.getVendorBalances(
    vendorId
  );

  const duplicateReference = await VendorPayout.exists({
    vendorId,
    externalReference: normalizedReference,
    _id: { $ne: result.payout._id },
  });

  if (!result.replayed) {
    void vendorNotificationService
      .notifyVendorPayoutRecorded({
        vendorId,
        amount: normalizedAmount,
        currency: balances.currency,
        method: normalizedMethod,
        externalReference: normalizedReference,
      })
      .catch(() => {});
  }

  return {
    payout: serializePayout(result.payout),
    balances,
    replayed: result.replayed,
    duplicateReference: Boolean(duplicateReference),
  };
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

const getVendorPayouts = async (vendorId, query = {}) => {
  assertObjectId(vendorId, "vendor ID");

  const { page, limit, from, to } = normalizePayoutQuery(query);
  const skip = (page - 1) * limit;

  const filter = { vendorId };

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

  return {
    payouts: payouts.map(serializePayout),
    balances: await vendorLedgerService.getVendorBalances(
      vendorId
    ),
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

const vendorPayoutService = {
  getVendorPayouts,
  recordVendorPayout,
  serializePayout,
};

export default vendorPayoutService;

export { getVendorPayouts, recordVendorPayout, serializePayout };
