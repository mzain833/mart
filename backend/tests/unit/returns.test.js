import assert from "node:assert/strict";
import { test } from "node:test";

import settlement from "../../src/config/settlement.js";
import {
  getRemainingRefundable,
  getReturnWindowEndsAt,
  isReturnWindowOpen,
} from "../../src/services/order/refund.service.js";
import {
  approveReturnSchema,
  createReturnRequestSchema,
  directRefundSchema,
  rejectReturnSchema,
} from "../../src/validators/order/return.validator.js";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

test("getRemainingRefundable subtracts the line discount and prior refunds", () => {
  const orderItem = {
    unitPrice: 100,
    quantity: 2,
    discount: 10,
    refundedAmount: 50,
  };

  assert.equal(getRemainingRefundable(orderItem), 140);

  orderItem.refundedAmount = 190;
  assert.equal(getRemainingRefundable(orderItem), 0);

  // Legacy items without a refundedAmount field treat it as zero.
  delete orderItem.refundedAmount;
  assert.equal(getRemainingRefundable(orderItem), 190);
});

test("return window starts at delivery and closes after the configured days", () => {
  assert.equal(getReturnWindowEndsAt({ deliveredAt: null }), null);

  const deliveredAt = new Date("2026-01-01T10:00:00.000Z");
  const endsAt = getReturnWindowEndsAt({ deliveredAt });

  assert.equal(
    endsAt.getTime(),
    deliveredAt.getTime() +
      settlement.returnWindowDays * DAY_IN_MS
  );

  assert.equal(
    isReturnWindowOpen(
      { deliveredAt },
      new Date(deliveredAt.getTime() + DAY_IN_MS)
    ),
    true
  );
  assert.equal(
    isReturnWindowOpen({ deliveredAt }, endsAt),
    true
  );
  assert.equal(
    isReturnWindowOpen(
      { deliveredAt },
      new Date(endsAt.getTime() + 1)
    ),
    false
  );
  assert.equal(isReturnWindowOpen({ deliveredAt: null }), false);
});

test("return validators trim, enforce reason length, and reject extra fields", () => {
  assert.deepEqual(
    createReturnRequestSchema.parse({
      reason: "  Damaged item arrived.  ",
    }),
    { reason: "Damaged item arrived." }
  );

  assert.equal(
    createReturnRequestSchema.safeParse({ reason: "oops" }).success,
    false
  );
  assert.equal(
    createReturnRequestSchema.safeParse({
      reason: "Damaged item arrived.",
      amount: 500,
    }).success,
    false
  );

  assert.deepEqual(approveReturnSchema.parse({}), {
    note: "",
    restock: true,
  });
  assert.deepEqual(
    approveReturnSchema.parse({ note: "Checked photos.", restock: false }),
    { note: "Checked photos.", restock: false }
  );

  assert.equal(
    rejectReturnSchema.safeParse({
      reason: "No proof of damage provided.",
    }).success,
    true
  );
  assert.equal(
    rejectReturnSchema.safeParse({ reason: "no" }).success,
    false
  );

  assert.equal(
    directRefundSchema.safeParse({
      reason: "Goodwill refund.",
      restock: false,
    }).success,
    true
  );
  assert.equal(
    directRefundSchema.safeParse({ reason: "Goodwill refund." })
      .data.restock,
    true
  );
});
