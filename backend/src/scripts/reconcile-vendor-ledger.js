import "dotenv/config";

import mongoose from "mongoose";

import connectDatabase from "../config/database.js";
import Vendor from "../models/vendor/Vendor.Model.js";
import VendorLedger from "../models/vendor/VendorLedger.model.js";
import VendorPayout from "../models/vendor/VendorPayout.model.js";
import OrderItem from "../models/order/OrderItem.model.js";
import { roundMoney } from "../utils/money.js";
import {
  getCommissionAmount,
  getOrderItemLineTotal,
} from "../utils/orderStatus.js";

// Read-only reconciliation for the vendor settlement ledger. It never writes
// or repairs data: it reports drift so an operator can decide on a correction.
// Run with `npm run ledger:reconcile`.

const BATCH_SIZE = Number.parseInt(
  process.env.LEDGER_RECONCILE_BATCH_SIZE || "200",
  10
);

const MONEY_TOLERANCE_CENTS = 0;

const report = {
  success: false,
  saleEntriesChecked: 0,
  reversalEntriesChecked: 0,
  orderItemsChecked: 0,
  payoutsChecked: 0,
  allocationsChecked: 0,
  totalLedgerNet: 0,
  totalPaid: 0,
  issues: [],
  completedAt: null,
};

const toId = (value) => {
  if (!value) return null;

  return value.toString().toLowerCase();
};

const toNumber = (value) => {
  if (value === null || value === undefined) return null;

  const normalized =
    typeof value === "object" && typeof value.toString === "function"
      ? value.toString()
      : value;

  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : null;
};

const toCents = (value) => {
  const amount = toNumber(value);

  if (amount === null) return null;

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

const sameNumber = (left, right) =>
  typeof left === "number" &&
  typeof right === "number" &&
  Math.abs(left - right) <= 1e-9;

const addIssue = (code, details = {}) => {
  report.issues.push({ code, ...details });
};

const chunk = (values, size) => {
  const batches = [];

  for (let index = 0; index < values.length; index += size) {
    batches.push(values.slice(index, index + size));
  }

  return batches;
};

const verifyRequiredIndexes = async () => {
  const ledgerIndexes = await VendorLedger.collection.indexes();

  const ledgerEventIndex = ledgerIndexes.find(
    (index) =>
      index.name === "unique_vendor_ledger_event" &&
      index.unique === true
  );

  if (!ledgerEventIndex) {
    addIssue("LEDGER_EVENT_UNIQUE_INDEX_MISSING", {
      expectedIndex: "unique_vendor_ledger_event",
    });
  }

  const payoutIndexes = await VendorPayout.collection.indexes();

  const idempotencyIndex = payoutIndexes.find(
    (index) =>
      index.name === "unique_vendor_payout_idempotency_key" &&
      index.unique === true
  );

  if (!idempotencyIndex) {
    addIssue("PAYOUT_IDEMPOTENCY_UNIQUE_INDEX_MISSING", {
      expectedIndex: "unique_vendor_payout_idempotency_key",
    });
  }

  const allocationIndex = payoutIndexes.find(
    (index) =>
      index.name === "unique_payout_ledger_allocation" &&
      index.unique === true
  );

  if (!allocationIndex) {
    addIssue("PAYOUT_ALLOCATION_UNIQUE_INDEX_MISSING", {
      expectedIndex: "unique_payout_ledger_allocation",
    });
  }
};

const verifyEntryAmounts = (entry, { expectPositive }) => {
  const gross = toNumber(entry.gross);
  const commission = toNumber(entry.commission);
  const net = toNumber(entry.net);
  const rate = toNumber(entry.commissionRate);

  if (
    gross === null ||
    commission === null ||
    net === null ||
    rate === null
  ) {
    addIssue("LEDGER_AMOUNT_NOT_NUMERIC", {
      entryId: toId(entry._id),
      entryType: entry.entryType,
    });

    return null;
  }

  if (rate < 0 || rate > 1) {
    addIssue("LEDGER_COMMISSION_RATE_OUT_OF_RANGE", {
      entryId: toId(entry._id),
      commissionRate: rate,
    });
  }

  if (!sameMoney(net, roundMoney(gross - commission))) {
    addIssue("LEDGER_NET_MISMATCH", {
      entryId: toId(entry._id),
      gross,
      commission,
      net,
    });
  }

  const expectedCommission = getCommissionAmount(
    Math.abs(gross),
    rate
  );

  if (!sameMoney(Math.abs(commission), expectedCommission)) {
    addIssue("LEDGER_COMMISSION_MISMATCH", {
      entryId: toId(entry._id),
      gross,
      commission,
      commissionRate: rate,
      expectedCommission,
    });
  }

  if (expectPositive) {
    if (gross < 0) {
      addIssue("SALE_GROSS_NOT_POSITIVE", {
        entryId: toId(entry._id),
        gross,
      });
    }

    if (commission < 0) {
      addIssue("SALE_COMMISSION_NEGATIVE", {
        entryId: toId(entry._id),
        commission,
      });
    }

    if (net < 0) {
      addIssue("SALE_NET_NEGATIVE", {
        entryId: toId(entry._id),
        net,
      });
    }
  } else {
    if (gross > 0) {
      addIssue("REVERSAL_GROSS_NOT_NEGATIVE", {
        entryId: toId(entry._id),
        gross,
      });
    }

    if (commission > 0) {
      addIssue("REVERSAL_COMMISSION_POSITIVE", {
        entryId: toId(entry._id),
        commission,
      });
    }
  }

  return { gross, commission, net, rate };
};

const run = async () => {
  if (
    !Number.isSafeInteger(BATCH_SIZE) ||
    BATCH_SIZE < 1 ||
    BATCH_SIZE > 1000
  ) {
    throw new Error(
      "LEDGER_RECONCILE_BATCH_SIZE must be between 1 and 1000."
    );
  }

  await connectDatabase();

  await verifyRequiredIndexes();

  // Pass 1: sale entries. Amounts must be internally consistent and every
  // delivered item may accrue at most one sale entry.
  const saleByItemId = new Map();
  const saleByEntryId = new Map();

  const saleCursor = VendorLedger.find({ entryType: "sale" })
    .select(
      "_id vendorId orderId orderItemId gross commission net commissionRate availableAt eventKey"
    )
    .sort({ _id: 1 })
    .lean()
    .cursor({ batchSize: BATCH_SIZE });

  for await (const entry of saleCursor) {
    report.saleEntriesChecked += 1;

    const amounts = verifyEntryAmounts(entry, {
      expectPositive: true,
    });

    const itemId = toId(entry.orderItemId);

    if (!itemId) {
      addIssue("SALE_ITEM_REFERENCE_MISSING", {
        entryId: toId(entry._id),
      });
      continue;
    }

    const expectedEventKey = `${itemId}:sale`;

    if (entry.eventKey !== expectedEventKey) {
      addIssue("SALE_EVENT_KEY_MISMATCH", {
        entryId: toId(entry._id),
        expectedEventKey,
        eventKey: entry.eventKey,
      });
    }

    if (!(entry.availableAt instanceof Date)) {
      addIssue("SALE_AVAILABLE_AT_MISSING", {
        entryId: toId(entry._id),
      });
    }

    if (saleByItemId.has(itemId)) {
      addIssue("DUPLICATE_SALE_ENTRY", {
        orderItemId: itemId,
        firstEntryId: toId(saleByItemId.get(itemId).entryId),
        duplicateEntryId: toId(entry._id),
      });
      continue;
    }

    if (!amounts) continue;

    const sale = {
      entryId: entry._id,
      vendorId: entry.vendorId,
      orderId: entry.orderId,
      gross: amounts.gross,
      net: amounts.net,
      rate: amounts.rate,
      reversedGross: 0,
    };

    saleByItemId.set(itemId, sale);
    saleByEntryId.set(toId(entry._id), sale);
    report.totalLedgerNet = roundMoney(
      report.totalLedgerNet + amounts.net
    );
  }

  // Pass 2: reversal entries. A reversal must belong to a sale, may not
  // reverse more than the item earned, and the sequence must be contiguous.
  const reversedByItemId = new Map();
  const reversalIdsByItemId = new Map();
  const reversalSequencesByItemId = new Map();

  const reversalCursor = VendorLedger.find({
    entryType: "reversal",
  })
    .select(
      "_id vendorId orderId orderItemId gross commission net commissionRate availableAt eventKey"
    )
    .sort({ _id: 1 })
    .lean()
    .cursor({ batchSize: BATCH_SIZE });

  for await (const entry of reversalCursor) {
    report.reversalEntriesChecked += 1;

    const amounts = verifyEntryAmounts(entry, {
      expectPositive: false,
    });

    const itemId = toId(entry.orderItemId);

    if (!itemId) {
      addIssue("REVERSAL_ITEM_REFERENCE_MISSING", {
        entryId: toId(entry._id),
      });
      continue;
    }

    const sale = saleByItemId.get(itemId);

    if (!sale) {
      addIssue("REVERSAL_WITHOUT_SALE", {
        entryId: toId(entry._id),
        orderItemId: itemId,
      });
      continue;
    }

    if (toId(entry.vendorId) !== toId(sale.vendorId)) {
      addIssue("REVERSAL_VENDOR_MISMATCH", {
        entryId: toId(entry._id),
        orderItemId: itemId,
        saleVendorId: toId(sale.vendorId),
        reversalVendorId: toId(entry.vendorId),
      });
    }

    const eventKeyMatch = String(entry.eventKey || "").match(
      /:reversal:(\d+)$/
    );

    if (
      !eventKeyMatch ||
      entry.eventKey !== `${itemId}:reversal:${eventKeyMatch[1]}`
    ) {
      addIssue("REVERSAL_EVENT_KEY_MISMATCH", {
        entryId: toId(entry._id),
        eventKey: entry.eventKey,
      });
    } else {
      const sequences =
        reversalSequencesByItemId.get(itemId) || new Set();

      sequences.add(Number(eventKeyMatch[1]));
      reversalSequencesByItemId.set(itemId, sequences);
    }

    const reversalIds = reversalIdsByItemId.get(itemId) || [];
    reversalIds.push(toId(entry._id));
    reversalIdsByItemId.set(itemId, reversalIds);

    if (amounts) {
      const reversedGross = roundMoney(
        (reversedByItemId.get(itemId) || 0) +
          Math.abs(amounts.gross)
      );

      reversedByItemId.set(itemId, reversedGross);
      sale.reversedGross = reversedGross;

      if (toCents(reversedGross) > toCents(sale.gross)) {
        addIssue("REVERSAL_EXCEEDS_SALE_GROSS", {
          orderItemId: itemId,
          saleGross: sale.gross,
          reversedGross,
        });
      }
    }

    if (amounts) {
      report.totalLedgerNet = roundMoney(
        report.totalLedgerNet + amounts.net
      );
    }
  }

  for (const [itemId, sequences] of reversalSequencesByItemId) {
    const expectedCount = sequences.size;

    for (let sequence = 1; sequence <= expectedCount; sequence += 1) {
      if (!sequences.has(sequence)) {
        addIssue("REVERSAL_SEQUENCE_GAP", {
          orderItemId: itemId,
          missingSequence: sequence,
        });
      }
    }
  }

  // Pass 3: delivered order items referenced by the ledger. Snapshots must
  // still explain the accrued amounts, and refund bookkeeping must agree with
  // the reversal entries.
  const saleItemIds = [...saleByItemId.keys()];

  for (const batch of chunk(saleItemIds, BATCH_SIZE)) {
    const items = await OrderItem.find({
      _id: { $in: batch },
    })
      .select(
        "_id orderId vendorId status unitPrice quantity discount commissionRate refundedAmount refunds"
      )
      .lean();

    const itemById = new Map(
      items.map((item) => [toId(item._id), item])
    );

    for (const itemId of batch) {
      report.orderItemsChecked += 1;

      const sale = saleByItemId.get(itemId);
      const item = itemById.get(itemId);

      if (!item) {
        addIssue("SALE_ORDER_ITEM_MISSING", {
          orderItemId: itemId,
          entryId: toId(sale.entryId),
        });
        continue;
      }

      if (item.status !== "delivered") {
        addIssue("SALE_ITEM_NOT_DELIVERED", {
          orderItemId: itemId,
          status: item.status,
        });
      }

      if (toId(item.vendorId) !== toId(sale.vendorId)) {
        addIssue("SALE_ITEM_VENDOR_MISMATCH", {
          orderItemId: itemId,
          itemVendorId: toId(item.vendorId),
          entryVendorId: toId(sale.vendorId),
        });
      }

      if (toId(item.orderId) !== toId(sale.orderId)) {
        addIssue("SALE_ITEM_ORDER_MISMATCH", {
          orderItemId: itemId,
          itemOrderId: toId(item.orderId),
          entryOrderId: toId(sale.orderId),
        });
      }

      const expectedGross = getOrderItemLineTotal({
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        discount: item.discount,
      });

      if (!sameMoney(expectedGross, sale.gross)) {
        addIssue("SALE_GROSS_ITEM_MISMATCH", {
          orderItemId: itemId,
          entryGross: sale.gross,
          itemGross: expectedGross,
        });
      }

      if (
        !sameNumber(
          toNumber(item.commissionRate),
          sale.rate
        )
      ) {
        addIssue("SALE_ITEM_COMMISSION_RATE_MISMATCH", {
          orderItemId: itemId,
          itemCommissionRate: toNumber(item.commissionRate),
          entryCommissionRate: sale.rate,
        });
      }

      checkRefundBookkeeping({
        item,
        itemId,
        sale,
        reverseIds: reversalIdsByItemId.get(itemId) || [],
      });
    }
  }

  // Pass 4: payouts. Allocations must add up to the payout amount, belong to
  // the same vendor, and settle each ledger entry at most once.
  const allocatedEntryIds = new Map();
  const payoutVendorIds = new Set();

  const payoutCursor = VendorPayout.find({})
    .select(
      "_id vendorId amount currency allocations recordedAt externalReference"
    )
    .sort({ _id: 1 })
    .lean()
    .cursor({ batchSize: BATCH_SIZE });

  for await (const payout of payoutCursor) {
    report.payoutsChecked += 1;
    report.totalPaid = roundMoney(
      report.totalPaid + (toNumber(payout.amount) || 0)
    );

    payoutVendorIds.add(toId(payout.vendorId));

    const allocations = Array.isArray(payout.allocations)
      ? payout.allocations
      : [];

    if (allocations.length === 0) {
      addIssue("PAYOUT_WITHOUT_ALLOCATIONS", {
        payoutId: toId(payout._id),
      });
    }

    let allocatedTotal = 0;

    for (const allocation of allocations) {
      report.allocationsChecked += 1;

      const amount = toNumber(allocation.amount);
      const entryId = toId(allocation.ledgerEntryId);

      if (amount === null || amount <= 0 || !entryId) {
        addIssue("PAYOUT_ALLOCATION_INVALID", {
          payoutId: toId(payout._id),
          ledgerEntryId: entryId,
          amount: allocation.amount,
        });
        continue;
      }

      allocatedTotal = roundMoney(allocatedTotal + amount);

      const sale = saleByEntryId.get(entryId);

      if (!sale) {
        addIssue("PAYOUT_ALLOCATION_ENTRY_NOT_FOUND", {
          payoutId: toId(payout._id),
          ledgerEntryId: entryId,
        });
      } else {
        if (toId(sale.vendorId) !== toId(payout.vendorId)) {
          addIssue("PAYOUT_ALLOCATION_VENDOR_MISMATCH", {
            payoutId: toId(payout._id),
            ledgerEntryId: entryId,
            payoutVendorId: toId(payout.vendorId),
            entryVendorId: toId(sale.vendorId),
          });
        }

        if (toCents(amount) > toCents(sale.net)) {
          addIssue("PAYOUT_ALLOCATION_EXCEEDS_ENTRY_NET", {
            payoutId: toId(payout._id),
            ledgerEntryId: entryId,
            allocationAmount: amount,
            entryNet: sale.net,
          });
        }
      }

      const previousPayoutId = allocatedEntryIds.get(entryId);

      if (previousPayoutId) {
        addIssue("LEDGER_ENTRY_ALLOCATED_TWICE", {
          ledgerEntryId: entryId,
          firstPayoutId: previousPayoutId,
          duplicatePayoutId: toId(payout._id),
        });
      } else {
        allocatedEntryIds.set(entryId, toId(payout._id));
      }
    }

    if (!sameMoney(allocatedTotal, payout.amount)) {
      addIssue("PAYOUT_ALLOCATION_TOTAL_MISMATCH", {
        payoutId: toId(payout._id),
        payoutAmount: toNumber(payout.amount),
        allocatedTotal,
      });
    }
  }

  const vendorIds = [...payoutVendorIds].filter(Boolean);

  if (vendorIds.length > 0) {
    const vendors = await Vendor.find({
      _id: { $in: vendorIds },
    })
      .select("_id")
      .lean();

    const knownVendorIds = new Set(
      vendors.map((vendor) => toId(vendor._id))
    );

    for (const vendorId of vendorIds) {
      if (!knownVendorIds.has(vendorId)) {
        addIssue("PAYOUT_VENDOR_NOT_FOUND", { vendorId });
      }
    }
  }

  report.success = report.issues.length === 0;
  report.completedAt = new Date().toISOString();

  console.log(JSON.stringify(report, null, 2));

  if (!report.success) {
    process.exitCode = 1;
  }
};

const checkRefundBookkeeping = ({
  item,
  itemId,
  sale,
  reverseIds,
}) => {
  const refunds = Array.isArray(item.refunds) ? item.refunds : [];
  const refundedAmount = roundMoney(item.refundedAmount || 0);
  const reversedGross = roundMoney(sale.reversedGross || 0);
  const reverseIdSet = new Set(reverseIds);

  const refundSum = roundMoney(
    refunds.reduce(
      (total, refund) => total + (toNumber(refund.amount) || 0),
      0
    )
  );

  if (!sameMoney(refundSum, refundedAmount)) {
    addIssue("REFUND_RECORD_TOTAL_MISMATCH", {
      orderItemId: itemId,
      refundedAmount,
      refundSum,
    });
  }

  if (!sameMoney(reversedGross, refundedAmount)) {
    addIssue("REFUND_REVERSAL_TOTAL_MISMATCH", {
      orderItemId: itemId,
      refundedAmount,
      reversedGross,
    });
  }

  if (toCents(refundedAmount) > toCents(sale.gross)) {
    addIssue("REFUND_EXCEEDS_ITEM_GROSS", {
      orderItemId: itemId,
      refundedAmount,
      itemGross: sale.gross,
    });
  }

  for (const refund of refunds) {
    const ledgerEntryId = toId(refund.ledgerEntryId);

    if (ledgerEntryId && !reverseIdSet.has(ledgerEntryId)) {
      addIssue("REFUND_LEDGER_ENTRY_NOT_FOUND", {
        orderItemId: itemId,
        ledgerEntryId,
      });
    }
  }
};

try {
  await run();
} catch (error) {
  console.error("Ledger reconciliation failed:", error);

  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => {});
  }
}
