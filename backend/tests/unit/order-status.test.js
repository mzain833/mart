
import assert from "node:assert/strict";
import test from "node:test";

import {
  CANCELLABLE_ORDER_ITEM_STATUSES,
  deriveOrderStatus,
  getCommissionAmount,
  getOrderItemLineTotal,
  isValidOrderItemTransition,
} from "../../src/utils/orderStatus.js";

const STATUS_RULE_CASES = [
  {
    label: "a single placed item keeps the order placed",
    statuses: ["placed"],
    expected: "placed",
  },
  {
    label: "the minimum stage wins across active items",
    statuses: ["confirmed", "placed"],
    expected: "placed",
  },
  {
    label: "all confirmed items produce a confirmed order",
    statuses: ["confirmed", "confirmed"],
    expected: "confirmed",
  },
  {
    label: "processing mixed with confirmed stays confirmed",
    statuses: ["processing", "confirmed"],
    expected: "confirmed",
  },
  {
    label: "all processing items produce a processing order",
    statuses: ["processing", "processing"],
    expected: "processing",
  },
  {
    label: "shipped mixed with processing stays processing",
    statuses: ["shipped", "processing"],
    expected: "processing",
  },
  {
    label: "all shipped items produce a shipped order",
    statuses: ["shipped", "shipped"],
    expected: "shipped",
  },
  {
    label: "one delivered item with a shipped sibling is partially delivered",
    statuses: ["delivered", "shipped"],
    expected: "partially_delivered",
  },
  {
    label: "one delivered item with a cancelled sibling is partially delivered",
    statuses: ["delivered", "cancelled"],
    expected: "partially_delivered",
  },
  {
    label: "all delivered items produce a delivered order",
    statuses: ["delivered", "delivered"],
    expected: "delivered",
  },
  {
    label: "all cancelled items produce a cancelled order",
    statuses: ["cancelled", "cancelled"],
    expected: "cancelled",
  },
  {
    label: "a cancelled item does not hide the remaining placed item",
    statuses: ["cancelled", "placed"],
    expected: "placed",
  },
  {
    label: "a cancelled item does not hide the remaining shipped item",
    statuses: ["cancelled", "shipped"],
    expected: "shipped",
  },
  {
    label: "a delivered item plus any other non-delivered item is partial",
    statuses: ["cancelled", "delivered", "delivered"],
    expected: "partially_delivered",
  },
];

for (const testCase of STATUS_RULE_CASES) {
  test(`deriveOrderStatus: ${testCase.label}`, () => {
    assert.equal(
      deriveOrderStatus(testCase.statuses),
      testCase.expected
    );
  });
}

test("deriveOrderStatus requires at least one item", () => {
  assert.throws(() => deriveOrderStatus([]), TypeError);
  assert.throws(() => deriveOrderStatus(null), TypeError);
});

test("deriveOrderStatus rejects unknown statuses", () => {
  assert.throws(
    () => deriveOrderStatus(["placed", "lost"]),
    TypeError
  );
});

test("item transitions follow the lifecycle and allow pre-ship cancellation", () => {
  assert.equal(isValidOrderItemTransition("placed", "confirmed"), true);
  assert.equal(isValidOrderItemTransition("placed", "cancelled"), true);
  assert.equal(isValidOrderItemTransition("confirmed", "processing"), true);
  assert.equal(isValidOrderItemTransition("confirmed", "cancelled"), true);
  assert.equal(isValidOrderItemTransition("processing", "shipped"), true);
  assert.equal(isValidOrderItemTransition("processing", "cancelled"), true);
  assert.equal(isValidOrderItemTransition("shipped", "delivered"), true);
  assert.equal(isValidOrderItemTransition("shipped", "cancelled"), false);
  assert.equal(isValidOrderItemTransition("delivered", "cancelled"), false);
  assert.equal(isValidOrderItemTransition("placed", "delivered"), false);
  assert.equal(isValidOrderItemTransition("cancelled", "confirmed"), false);
});

test("only pre-shipment items are cancellable", () => {
  assert.deepEqual(CANCELLABLE_ORDER_ITEM_STATUSES, [
    "placed",
    "confirmed",
    "processing",
  ]);
});

test("line totals and commissions use two-decimal money rounding", () => {
  assert.equal(
    getOrderItemLineTotal({
      unitPrice: 19.99,
      quantity: 3,
      discount: 0.5,
    }),
    59.47
  );

  assert.equal(getCommissionAmount(59.47, 0.1), 5.95);
  assert.equal(getCommissionAmount(100, 0.125), 12.5);
  assert.equal(getCommissionAmount(0, 0.2), 0);
});
