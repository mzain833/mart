import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import nodemailer from "nodemailer";

import customerEmailService from "../../src/services/email/customer-email.service.js";

const ENV_KEYS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_REQUIRE_TLS",
  "SMTP_USER",
  "SMTP_APP_PASSWORD",
  "SMTP_FROM_NAME",
  "SMTP_FROM_EMAIL",
  "SMTP_REPLY_TO",
  "CLIENT_URL",
];

const originalEnv = {};
let sendMailMock;
let transportMock;

const sampleOrder = (overrides = {}) => ({
  _id: "66a000000000000000000001",
  orderNumber: "NEXA-20260101-ABC12345",
  user: "66a000000000000000000002",
  customer: {
    fullName: "Ali Khan",
    email: "ali@example.com",
    phone: "03001234567",
    addressLine1: "House 12, Main Street",
    addressLine2: "Flat 4",
    area: "F-7",
    city: "Islamabad",
    province: "Islamabad Capital Territory",
    postalCode: "44000",
  },
  items: [
    {
      product: {
        sku: "SKU-ONE",
        name: "Classic Leather Wallet",
      },
      quantity: 2,
      unitPrice: 1500,
      lineTotal: 3000,
    },
  ],
  subtotal: 3000,
  deliveryFee: 250,
  total: 3250,
  ...overrides,
});

const sampleRequest = (overrides = {}) => ({
  _id: "66a000000000000000000010",
  orderId: "66a000000000000000000001",
  orderItemId: "66a000000000000000000011",
  orderNumber: "NEXA-20260101-ABC12345",
  product: {
    name: "Classic Leather Wallet",
    sku: "SKU-ONE",
  },
  quantity: 2,
  amount: 3000,
  reason: "Item arrived damaged in transit.",
  status: "pending",
  source: "customer",
  decisionNote: "",
  refundAmount: 0,
  ...overrides,
});

before(() => {
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
  }

  process.env.SMTP_HOST = "smtp.example.test";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_SECURE = "false";
  process.env.SMTP_REQUIRE_TLS = "true";
  process.env.SMTP_USER = "mailer@example.test";
  process.env.SMTP_APP_PASSWORD = "app-password";
  process.env.SMTP_FROM_NAME = "NexaMart";
  process.env.SMTP_FROM_EMAIL = "no-reply@example.test";
  process.env.SMTP_REPLY_TO = "support@example.test";
  process.env.CLIENT_URL = "https://shop.example.test";

  sendMailMock = mock.fn(async () => ({
    messageId: "test-message-id",
  }));

  transportMock = mock.method(
    nodemailer,
    "createTransport",
    () => ({ sendMail: sendMailMock })
  );
});

beforeEach(() => {
  sendMailMock.mock.resetCalls();
});

after(() => {
  transportMock.mock.restore();

  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

const getLastSentMail = () => {
  assert.equal(sendMailMock.mock.callCount(), 1);

  return sendMailMock.mock.calls[0].arguments[0];
};

const SCENARIOS = [
  {
    name: "order confirmation",
    send: () =>
      customerEmailService.sendOrderConfirmationEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        order: sampleOrder(),
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /order NEXA-20260101-ABC12345 is confirmed/,
    htmlIncludes: ["Classic Leather Wallet", "Rs 3,000.00", "Rs 3,250.00"],
    textIncludes: ["Classic Leather Wallet", "Total: Rs 3,250.00"],
  },
  {
    name: "order shipped",
    send: () =>
      customerEmailService.sendOrderShippedEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        order: sampleOrder(),
        items: [{ name: "Classic Leather Wallet", sku: "SKU-ONE", quantity: 2 }],
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /order NEXA-20260101-ABC12345 has shipped/,
    htmlIncludes: ["Classic Leather Wallet", "has been shipped"],
    textIncludes: ["Classic Leather Wallet", "has been shipped"],
  },
  {
    name: "order delivered",
    send: () =>
      customerEmailService.sendOrderDeliveredEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        order: sampleOrder(),
        items: [{ name: "Classic Leather Wallet", sku: "SKU-ONE", quantity: 2 }],
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /order NEXA-20260101-ABC12345 has been delivered/,
    htmlIncludes: ["Classic Leather Wallet", "has been delivered"],
    textIncludes: ["Classic Leather Wallet", "has been delivered"],
  },
  {
    name: "whole order cancelled",
    send: () =>
      customerEmailService.sendOrderCancelledEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        order: sampleOrder(),
        items: [{ name: "Classic Leather Wallet", sku: "SKU-ONE", quantity: 2 }],
        reason: "Cancelled at customer request.",
        wholeOrder: true,
      }),
    subjectPattern: /order NEXA-20260101-ABC12345 was cancelled/,
    htmlIncludes: [
      "Classic Leather Wallet",
      "Cancelled at customer request.",
      "Your order has been cancelled",
    ],
    textIncludes: ["Classic Leather Wallet", "Cancelled at customer request."],
  },
  {
    name: "partial order cancellation",
    send: () =>
      customerEmailService.sendOrderCancelledEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        order: sampleOrder(),
        items: [{ name: "Classic Leather Wallet", sku: "SKU-ONE", quantity: 2 }],
        reason: "Out of stock with the vendor.",
        wholeOrder: false,
      }),
    subjectPattern: /Items from your NexaMart order NEXA-20260101-ABC12345 were cancelled/,
    htmlIncludes: ["Classic Leather Wallet", "Out of stock with the vendor."],
    textIncludes: ["Classic Leather Wallet", "Out of stock with the vendor."],
  },
  {
    name: "return requested",
    send: () =>
      customerEmailService.sendReturnRequestedEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        request: sampleRequest(),
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /Return request received for order NEXA-20260101-ABC12345/,
    htmlIncludes: ["Classic Leather Wallet", "Rs 3,000.00", "Item arrived damaged"],
    textIncludes: ["Classic Leather Wallet", "Rs 3,000.00"],
  },
  {
    name: "return rejected",
    send: () =>
      customerEmailService.sendReturnRejectedEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        request: sampleRequest({
          status: "rejected",
          decisionNote: "Photos of the damage were not provided.",
        }),
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /Update on your return request for order NEXA-20260101-ABC12345/,
    htmlIncludes: [
      "Classic Leather Wallet",
      "Photos of the damage were not provided.",
    ],
    textIncludes: [
      "Classic Leather Wallet",
      "Photos of the damage were not provided.",
    ],
  },
  {
    name: "return refunded",
    send: () =>
      customerEmailService.sendReturnRefundedEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        request: sampleRequest({
          status: "refunded",
          refundAmount: 3000,
          decisionNote: "Return approved after inspection.",
        }),
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /Return approved and refund processed for order NEXA-20260101-ABC12345/,
    htmlIncludes: [
      "Classic Leather Wallet",
      "Rs 3,000.00",
      "Return approved after inspection.",
      "Your return has been approved",
    ],
    textIncludes: ["Refund amount: Rs 3,000.00"],
  },
  {
    name: "direct admin refund",
    send: () =>
      customerEmailService.sendReturnRefundedEmail({
        to: "ali@example.com",
        customerName: "Ali Khan",
        request: sampleRequest({
          source: "admin",
          status: "refunded",
          refundAmount: 3000,
          reason: "Refund issued by support.",
        }),
        orderUrl:
          "https://shop.example.test/account/orders/66a000000000000000000001",
      }),
    subjectPattern: /Refund processed for order NEXA-20260101-ABC12345/,
    htmlIncludes: ["Classic Leather Wallet", "Rs 3,000.00", "Your refund has been processed"],
    textIncludes: ["A refund has been processed"],
  },
];

for (const scenario of SCENARIOS) {
  test(`customer email: ${scenario.name} sends HTML and plain text through SMTP`, async () => {
    await scenario.send();

    const mail = getLastSentMail();

    assert.equal(mail.to, "ali@example.com");
    assert.match(mail.subject, scenario.subjectPattern);
    assert.equal(mail.from.address, "no-reply@example.test");
    assert.equal(mail.replyTo, "support@example.test");
    assert.equal(mail.headers["Auto-Submitted"], "auto-generated");
    assert.ok(mail.html.includes("<!DOCTYPE html>"));
    assert.ok(mail.html.includes("NEXAMART") || mail.html.includes("NEXA<span"));
    assert.ok(mail.text.length > 40);

    for (const value of scenario.htmlIncludes) {
      assert.ok(
        mail.html.includes(value),
        `HTML should include ${JSON.stringify(value)}`
      );
    }

    for (const value of scenario.textIncludes) {
      assert.ok(
        mail.text.includes(value),
        `Text should include ${JSON.stringify(value)}`
      );
    }
  });
}

test("guest order confirmation includes the private guest access link", async () => {
  const guestToken = "a".repeat(64);
  const orderUrl = `https://shop.example.test/order-confirmation/66a000000000000000000001?token=${guestToken}`;

  await customerEmailService.sendOrderConfirmationEmail({
    to: "guest@example.com",
    customerName: "Guest Buyer",
    order: sampleOrder({
      user: null,
      customer: {
        ...sampleOrder().customer,
        fullName: "Guest Buyer",
        email: "guest@example.com",
      },
    }),
    orderUrl,
  });

  const mail = getLastSentMail();

  assert.equal(mail.to, "guest@example.com");
  assert.ok(mail.html.includes(guestToken));
  assert.ok(mail.text.includes(orderUrl));
  assert.ok(mail.text.includes("guest checkout"));
  assert.ok(mail.html.includes("Please do not share this link"));
});

test("dynamic HTML content is escaped in every customer email", async () => {
  const maliciousName = `<script>alert("x")</script> & Co`;
  const order = sampleOrder({
    orderNumber: "NEXA-ESCAPE-TEST",
    customer: {
      ...sampleOrder().customer,
      fullName: `Ali <b>Khan</b>`,
    },
    items: [
      {
        product: {
          sku: `SKU-<img src=x onerror="alert(1)">`,
          name: maliciousName,
        },
        quantity: 1,
        unitPrice: 100,
        lineTotal: 100,
      },
    ],
  });

  await customerEmailService.sendOrderConfirmationEmail({
    to: "ali@example.com",
    customerName: `Ali <b>Khan</b>`,
    order,
  });

  const mail = getLastSentMail();

  assert.ok(mail.html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co"));
  assert.ok(!mail.html.includes("<script>alert"));
  assert.ok(!mail.html.includes("<img src=x"));
  assert.ok(mail.html.includes("Ali &lt;b&gt;Khan&lt;/b&gt;"));

  sendMailMock.mock.resetCalls();

  await customerEmailService.sendOrderCancelledEmail({
    to: "ali@example.com",
    customerName: `Ali <b>Khan</b>`,
    order,
    items: [{ name: maliciousName, sku: "SKU-1", quantity: 1 }],
    reason: `<a href="https://evil.test">click</a>`,
    wholeOrder: true,
  });

  const cancelMail = getLastSentMail();

  assert.ok(cancelMail.html.includes("&lt;a href=&quot;https://evil.test&quot;&gt;click&lt;/a&gt;"));
  assert.ok(!cancelMail.html.includes('href="https://evil.test"'));
});

test("customer emails are skipped when the recipient is empty", async () => {
  const result = await customerEmailService.sendOrderConfirmationEmail({
    to: "   ",
    customerName: "Ali Khan",
    order: sampleOrder(),
  });

  assert.equal(result, null);
  assert.equal(sendMailMock.mock.callCount(), 0);
});
