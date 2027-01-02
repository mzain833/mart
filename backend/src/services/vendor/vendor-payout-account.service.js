import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import AuditEvent from "../../models/audit/AuditEvent.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import {
  decryptPayoutValue,
  encryptPayoutValue,
  getAccountLast4,
  maskAccountNumber,
} from "../../utils/payoutCrypto.js";
import logger from "../../utils/logger.js";
import vendorNotificationService from "./vendor-notification.service.js";

const assertValidObjectId = (id, label) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid ${label}.`
    );
  }
};

const serializeMaskedPayoutAccount = (payoutAccount) => {
  if (!payoutAccount || !payoutAccount.method) {
    return null;
  }

  const last4 = payoutAccount.accountNumberLast4 || "";

  return {
    method: payoutAccount.method,
    accountTitle: payoutAccount.accountTitle,
    providerName: payoutAccount.providerName,
    accountNumberLast4: last4,
    maskedAccountNumber: maskAccountNumber(last4),
    verificationStatus: payoutAccount.verificationStatus || "unverified",
    verifiedAt: payoutAccount.verifiedAt || null,
    verifiedBy: payoutAccount.verifiedBy || null,
    updatedAt: payoutAccount.updatedAt || null,
    updatedBy: payoutAccount.updatedBy || null,
  };
};

const getVendorPayoutAccount = async (vendorId) => {
  assertValidObjectId(vendorId, "vendor ID");

  const vendor = await Vendor.findById(vendorId)
    .select("+payoutAccount")
    .lean();

  if (!vendor) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  return serializeMaskedPayoutAccount(vendor.payoutAccount);
};

const upsertVendorPayoutAccount = async ({
  vendorId,
  actorId,
  method,
  accountTitle,
  providerName,
  accountNumber,
  requestId = "",
}) => {
  assertValidObjectId(vendorId, "vendor ID");
  assertValidObjectId(actorId, "actor ID");

  const existing = await Vendor.findById(vendorId)
    .select("+payoutAccount")
    .lean();

  if (!existing) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  const normalizedNumber = String(accountNumber ?? "").trim();
  const encryptedNumber = encryptPayoutValue(normalizedNumber);
  const last4 = getAccountLast4(normalizedNumber);
  const now = new Date();
  const before = serializeMaskedPayoutAccount(existing.payoutAccount);

  const nextPayoutAccount = {
    method,
    accountTitle: String(accountTitle).trim(),
    providerName: String(providerName).trim(),
    accountNumberEncrypted: encryptedNumber,
    accountNumberLast4: last4,
    verificationStatus: "unverified",
    verifiedAt: null,
    verifiedBy: null,
    updatedAt: now,
    updatedBy: actorId,
  };

  const updated = await Vendor.findByIdAndUpdate(
    vendorId,
    { $set: { payoutAccount: nextPayoutAccount } },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  )
    .select("+payoutAccount")
    .lean();

  if (!updated) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  const after = serializeMaskedPayoutAccount(updated.payoutAccount);

  await AuditEvent.create({
    actorId,
    action: "vendor.payout_account.updated",
    entityType: "Vendor",
    entityId: updated._id,
    before,
    after,
    reason: "",
    requestId,
  });

  void vendorNotificationService
    .notifyVendorPayoutAccountUpdated({
      vendorId: updated._id,
      action: "updated",
      method: after.method,
      maskedAccountNumber: after.maskedAccountNumber,
      verificationStatus: after.verificationStatus,
    })
    .catch((error) => {
      logger.error("vendor.notification.failed", {
        event: "payout_account.updated",
        vendorId: String(updated._id),
        error: error instanceof Error ? error.message : String(error),
      });
    });

  return after;
};

const verifyVendorPayoutAccount = async ({
  vendorId,
  actorId,
  status,
  reason = "",
  requestId = "",
}) => {
  assertValidObjectId(vendorId, "vendor ID");
  assertValidObjectId(actorId, "admin identity");

  const existing = await Vendor.findById(vendorId)
    .select("+payoutAccount")
    .lean();

  if (!existing) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  if (!existing.payoutAccount?.method) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Vendor has not submitted a payout account yet."
    );
  }

  const before = serializeMaskedPayoutAccount(existing.payoutAccount);
  const now = new Date();
  const isVerified = status === "verified";
  const account = existing.payoutAccount;

  // Compare-and-set on the account identity so a vendor update that lands
  // between the read and this write cannot be silently verified.
  const updated = await Vendor.findOneAndUpdate(
    {
      _id: vendorId,
      "payoutAccount.method": account.method,
      "payoutAccount.accountTitle": account.accountTitle,
      "payoutAccount.providerName": account.providerName,
      "payoutAccount.accountNumberEncrypted":
        account.accountNumberEncrypted,
      "payoutAccount.accountNumberLast4": account.accountNumberLast4,
    },
    {
      $set: {
        "payoutAccount.verificationStatus": status,
        "payoutAccount.verifiedAt": isVerified ? now : null,
        "payoutAccount.verifiedBy": isVerified ? actorId : null,
        "payoutAccount.updatedAt": now,
        "payoutAccount.updatedBy": actorId,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  )
    .select("+payoutAccount")
    .lean();

  if (!updated) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Payout account changed while it was being reviewed. Refresh and try again."
    );
  }

  const after = serializeMaskedPayoutAccount(updated.payoutAccount);

  await AuditEvent.create({
    actorId,
    action: isVerified
      ? "vendor.payout_account.verified"
      : "vendor.payout_account.unverified",
    entityType: "Vendor",
    entityId: updated._id,
    before,
    after,
    reason: String(reason || "").trim(),
    requestId,
  });

  void vendorNotificationService
    .notifyVendorPayoutAccountUpdated({
      vendorId: updated._id,
      action: isVerified ? "verified" : "unverified",
      method: after.method,
      maskedAccountNumber: after.maskedAccountNumber,
      verificationStatus: after.verificationStatus,
    })
    .catch((error) => {
      logger.error("vendor.notification.failed", {
        event: "payout_account.verification",
        vendorId: String(updated._id),
        error: error instanceof Error ? error.message : String(error),
      });
    });

  return after;
};

const revealVendorPayoutAccount = async ({
  vendorId,
  actorId,
  reason = "",
  requestId = "",
}) => {
  assertValidObjectId(vendorId, "vendor ID");
  assertValidObjectId(actorId, "admin identity");

  const vendor = await Vendor.findById(vendorId)
    .select("+payoutAccount")
    .lean();

  if (!vendor) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor not found."
    );
  }

  if (!vendor.payoutAccount?.accountNumberEncrypted) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Vendor has not submitted a payout account."
    );
  }

  const accountNumber = decryptPayoutValue(
    vendor.payoutAccount.accountNumberEncrypted
  );
  const masked = serializeMaskedPayoutAccount(vendor.payoutAccount);

  await AuditEvent.create({
    actorId,
    action: "vendor.payout_account.revealed",
    entityType: "Vendor",
    entityId: vendor._id,
    before: null,
    after: {
      method: masked.method,
      maskedAccountNumber: masked.maskedAccountNumber,
      verificationStatus: masked.verificationStatus,
    },
    reason: String(reason || "").trim(),
    requestId,
  });

  return {
    ...masked,
    accountNumber,
  };
};

const vendorPayoutAccountService = {
  getVendorPayoutAccount,
  revealVendorPayoutAccount,
  serializeMaskedPayoutAccount,
  upsertVendorPayoutAccount,
  verifyVendorPayoutAccount,
};

export default vendorPayoutAccountService;
export { serializeMaskedPayoutAccount };
