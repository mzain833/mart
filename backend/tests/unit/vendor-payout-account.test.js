import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";

import Vendor from "../../src/models/vendor/Vendor.Model.js";
import {
  decryptPayoutValue,
  encryptPayoutValue,
  getAccountLast4,
  isValidPayoutEncryptionKey,
  maskAccountNumber,
} from "../../src/utils/payoutCrypto.js";
import {
  revealPayoutAccountSchema,
  upsertPayoutAccountSchema,
  verifyPayoutAccountSchema,
} from "../../src/validators/vendor/vendor-payout-account.validator.js";
import { serializeMaskedPayoutAccount } from "../../src/services/vendor/vendor-payout-account.service.js";
import emailService from "../../src/services/email/email.service.js";
import { sanitizeEmailSubject } from "../../src/services/email/email.shared.js";

const TEST_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_KEY_BASE64 = crypto.randomBytes(32).toString("base64");

test("payoutCrypto validates 32-byte hex and base64 keys", () => {
  assert.equal(isValidPayoutEncryptionKey(TEST_KEY_HEX), true);
  assert.equal(isValidPayoutEncryptionKey(TEST_KEY_BASE64), true);
  assert.equal(isValidPayoutEncryptionKey("too-short"), false);
  assert.equal(isValidPayoutEncryptionKey(""), false);
});

test("payoutCrypto encrypts and decrypts round-trip with random IVs", () => {
  const previous = process.env.PAYOUT_ENCRYPTION_KEY;
  process.env.PAYOUT_ENCRYPTION_KEY = TEST_KEY_HEX;

  try {
    const plaintext = "PK36SCBL0000001123456702";
    const first = encryptPayoutValue(plaintext);
    const second = encryptPayoutValue(plaintext);

    assert.notEqual(first, plaintext);
    assert.notEqual(first, second);
    assert.equal(first.startsWith("v1:"), true);
    assert.equal(decryptPayoutValue(first), plaintext);
    assert.equal(decryptPayoutValue(second), plaintext);
    assert.equal(getAccountLast4(plaintext), "6702");
    assert.equal(maskAccountNumber("6702"), "****6702");
  } finally {
    if (previous === undefined) {
      delete process.env.PAYOUT_ENCRYPTION_KEY;
    } else {
      process.env.PAYOUT_ENCRYPTION_KEY = previous;
    }
  }
});

test("payoutCrypto fails cleanly when key is missing", () => {
  const previous = process.env.PAYOUT_ENCRYPTION_KEY;
  delete process.env.PAYOUT_ENCRYPTION_KEY;

  try {
    assert.throws(() => encryptPayoutValue("1234567890"), {
      statusCode: 503,
    });
  } finally {
    if (previous !== undefined) {
      process.env.PAYOUT_ENCRYPTION_KEY = previous;
    }
  }
});

test("payoutCrypto rejects tampered ciphertext and wrong keys safely", () => {
  const previous = process.env.PAYOUT_ENCRYPTION_KEY;
  process.env.PAYOUT_ENCRYPTION_KEY = TEST_KEY_HEX;

  try {
    const encrypted = encryptPayoutValue("PK36SCBL0000001123456702");
    const parts = encrypted.split(":");
    const tampered = [...parts];
    tampered[3] = Buffer.from(
      Buffer.from(parts[3], "base64").map((byte) => byte ^ 0xff)
    ).toString("base64");

    assert.throws(() => decryptPayoutValue(tampered.join(":")), {
      statusCode: 500,
    });
    assert.throws(() => decryptPayoutValue("not-a-valid-payload"), {
      statusCode: 500,
    });
    assert.throws(
      () => decryptPayoutValue("v1:%%%:%%%:%%%"),
      { statusCode: 500 }
    );

    process.env.PAYOUT_ENCRYPTION_KEY = TEST_KEY_BASE64;

    assert.throws(() => decryptPayoutValue(encrypted), {
      statusCode: 500,
    });
  } finally {
    if (previous === undefined) {
      delete process.env.PAYOUT_ENCRYPTION_KEY;
    } else {
      process.env.PAYOUT_ENCRYPTION_KEY = previous;
    }
  }
});

test("payoutCrypto normalizes account last4 across spaces and hyphens", () => {
  assert.equal(getAccountLast4("1234-5678-9012"), "9012");
  assert.equal(getAccountLast4("PK36 SCBL 0000 0011 2345 6702"), "6702");
  assert.equal(maskAccountNumber(""), "****");
});

test("sanitizeEmailSubject removes line breaks", () => {
  assert.equal(
    sanitizeEmailSubject("Payout account updated\r\nBcc: evil@example.com"),
    "Payout account updated Bcc: evil@example.com"
  );
});

test("upsertPayoutAccountSchema validates strictly", () => {
  const valid = upsertPayoutAccountSchema.safeParse({
    method: "bank_transfer",
    accountTitle: "Ali Raza Traders",
    providerName: "HBL",
    accountNumber: "PK36SCBL0000001123456702",
  });
  assert.equal(valid.success, true);

  const extraField = upsertPayoutAccountSchema.safeParse({
    method: "easypaisa",
    accountTitle: "Ali Raza",
    providerName: "Easypaisa",
    accountNumber: "03001234567",
    verificationStatus: "verified",
  });
  assert.equal(extraField.success, false);

  const badMethod = upsertPayoutAccountSchema.safeParse({
    method: "cash",
    accountTitle: "Ali Raza",
    providerName: "Cash",
    accountNumber: "1234567",
  });
  assert.equal(badMethod.success, false);

  assert.equal(
    verifyPayoutAccountSchema.safeParse({ status: "verified" }).success,
    true
  );
  assert.equal(
    verifyPayoutAccountSchema.safeParse({ status: "approved" }).success,
    false
  );
  assert.equal(
    revealPayoutAccountSchema.safeParse({ reason: "Manual payout" }).success,
    true
  );
});

test("Vendor payoutAccount schema enforces structure and hides by default", () => {
  assert.equal(Vendor.schema.path("payoutAccount").options.select, false);

  const vendor = new Vendor({
    ownerId: new mongoose.Types.ObjectId(),
    businessName: "Test Store",
    slug: "test-store",
    payoutAccount: {
      method: "jazzcash",
      accountTitle: "Test Owner",
      providerName: "JazzCash",
      accountNumberEncrypted: "v1:iv:tag:cipher",
      accountNumberLast4: "4321",
    },
  });

  const error = vendor.validateSync();
  assert.equal(error, undefined);
  assert.equal(vendor.payoutAccount.verificationStatus, "unverified");
});

test("serializeMaskedPayoutAccount never exposes encrypted or full account number", () => {
  const masked = serializeMaskedPayoutAccount({
    method: "bank_transfer",
    accountTitle: "Test Owner",
    providerName: "Meezan Bank",
    accountNumberEncrypted: "v1:secret:payload:here",
    accountNumberLast4: "9876",
    verificationStatus: "verified",
  });

  assert.equal(masked.maskedAccountNumber, "****9876");
  assert.equal("accountNumberEncrypted" in masked, false);
  assert.equal("accountNumber" in masked, false);
  assert.equal(typeof emailService.sendVendorPayoutAccountUpdatedEmail, "function");
});
