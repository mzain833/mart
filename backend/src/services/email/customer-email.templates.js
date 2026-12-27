// Customer transactional email templates. Every builder returns the final
// subject, plain-text body and HTML body so the email service only has to
// deliver a ready message. All dynamic values are escaped before they reach
// the HTML document.

import { BRAND, escapeHtml, formatMoney } from "./email.shared.js";

const sanitizeSubject = (value) =>
  String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();

const normalizeItems = (items = []) =>
  items.map((item) => ({
    name: item.name || item.product?.name || "Product",
    sku: item.sku || item.product?.sku || "",
    quantity: Number(item.quantity) || 0,
    lineTotal:
      item.lineTotal !== undefined && item.lineTotal !== null
        ? Number(item.lineTotal)
        : null,
  }));

const renderLayout = ({
  title,
  preheader,
  heading,
  intro,
  bodyHtml,
  ctaUrl = null,
  ctaLabel = "View your order",
  noteHtml = "",
}) => {
  const year = new Date().getFullYear();
  const safeTitle = escapeHtml(title);
  const safePreheader = escapeHtml(preheader);
  const safeHeading = escapeHtml(heading);
  const safeIntro = escapeHtml(intro);
  const safeCtaLabel = escapeHtml(ctaLabel);
  const safeCtaUrl = ctaUrl ? escapeHtml(ctaUrl) : "";

  const ctaHtml = safeCtaUrl
    ? `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0;">
                <tr>
                  <td style="border-radius:6px;background-color:${BRAND.gold};">
                    <a
                      href="${safeCtaUrl}"
                      style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:bold;color:${BRAND.ink};text-decoration:none;border-radius:6px;"
                    >
                      ${safeCtaLabel}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 24px;font-size:12px;line-height:1.6;word-break:break-all;">
                If the button does not work, copy and paste this link into your browser:<br />
                <a href="${safeCtaUrl}" style="color:#8a6a1f;">${safeCtaUrl}</a>
              </p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND.background};font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    ${safePreheader}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${BRAND.background};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid ${BRAND.border};border-radius:10px;">
          <tr>
            <td style="padding:32px 32px 24px;">
              <p style="margin:0 0 24px;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:0.18em;color:${BRAND.ink};">
                NEXA<span style="color:${BRAND.gold};">MART</span>
              </p>

              <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${BRAND.ink};">
                ${safeHeading}
              </h1>

              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
                ${safeIntro}
              </p>

              ${bodyHtml}
              ${ctaHtml}
              ${noteHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 24px;border-top:1px solid #f0eeea;font-size:12px;line-height:1.6;color:#9ca3af;">
              NexaMart &middot; Secure Shopping. Trusted Experience.<br />
              &copy; ${year} NexaMart. All rights reserved.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

const renderItemRowsHtml = (items, { showLineTotal = false } = {}) => {
  const rows = items
    .map((item) => {
      const safeName = escapeHtml(item.name);
      const safeSku = escapeHtml(item.sku);
      const quantity = Number(item.quantity) || 0;
      const lineTotalHtml =
        showLineTotal && Number.isFinite(item.lineTotal)
          ? `<td style="padding:8px 0;text-align:right;white-space:nowrap;">${escapeHtml(
              formatMoney(item.lineTotal)
            )}</td>`
          : "";

      return `
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #f0eeea;">
            <strong style="color:${BRAND.ink};">${safeName}</strong>
            ${
              safeSku
                ? `<br /><span style="font-size:12px;color:${BRAND.muted};">SKU: ${safeSku}</span>`
                : ""
            }
          </td>
          <td style="padding:8px 0;text-align:center;border-bottom:1px solid #f0eeea;white-space:nowrap;">
            ${quantity}
          </td>
          ${lineTotalHtml}
        </tr>`;
    })
    .join("");

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:16px 0;">
      <thead>
        <tr>
          <th style="text-align:left;padding:8px 0;border-bottom:1px solid ${BRAND.border};font-size:12px;color:${BRAND.muted};">
            Item
          </th>
          <th style="text-align:center;padding:8px 0;border-bottom:1px solid ${BRAND.border};font-size:12px;color:${BRAND.muted};">
            Qty
          </th>
          ${
            showLineTotal
              ? `<th style="text-align:right;padding:8px 0;border-bottom:1px solid ${BRAND.border};font-size:12px;color:${BRAND.muted};">Total</th>`
              : ""
          }
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>`;
};

const renderItemsText = (items, { showLineTotal = false } = {}) =>
  items.map((item) => {
    const sku = item.sku ? ` (${item.sku})` : "";
    const total =
      showLineTotal && Number.isFinite(item.lineTotal)
        ? ` - ${formatMoney(item.lineTotal)}`
        : "";

    return `- ${item.name}${sku} x${Number(item.quantity) || 0}${total}`;
  });

const renderTotalsHtml = ({ subtotal, deliveryFee, total }) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:8px 0 20px;">
    <tr>
      <td style="padding:4px 0;font-size:14px;color:${BRAND.body};">Subtotal</td>
      <td style="padding:4px 0;text-align:right;font-size:14px;color:${BRAND.body};">${escapeHtml(
        formatMoney(subtotal)
      )}</td>
    </tr>
    <tr>
      <td style="padding:4px 0;font-size:14px;color:${BRAND.body};">Delivery fee</td>
      <td style="padding:4px 0;text-align:right;font-size:14px;color:${BRAND.body};">${escapeHtml(
        formatMoney(deliveryFee)
      )}</td>
    </tr>
    <tr>
      <td style="padding:10px 0 0;border-top:1px solid ${BRAND.border};font-size:15px;font-weight:bold;color:${BRAND.ink};">
        Total
      </td>
      <td style="padding:10px 0 0;border-top:1px solid ${BRAND.border};text-align:right;font-size:15px;font-weight:bold;color:${BRAND.ink};">
        ${escapeHtml(formatMoney(total))}
      </td>
    </tr>
  </table>`;

const renderAddressHtml = (customer) => {
  const lines = [
    customer.fullName,
    customer.addressLine1,
    customer.addressLine2,
    [customer.area, customer.city].filter(Boolean).join(", "),
    [customer.province, customer.postalCode].filter(Boolean).join(" "),
  ].filter((line) => String(line || "").trim() !== "");

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 20px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      <tr>
        <td>
          <strong style="color:${BRAND.ink};">Delivery address</strong><br />
          ${lines.map((line) => escapeHtml(line)).join("<br />")}
        </td>
      </tr>
      <tr>
        <td style="padding-top:12px;">
          <strong style="color:${BRAND.ink};">Payment method</strong><br />
          Cash on Delivery
        </td>
      </tr>
    </table>`;
};

const renderAddressText = (customer) =>
  [
    customer.fullName,
    customer.addressLine1,
    customer.addressLine2,
    [customer.area, customer.city].filter(Boolean).join(", "),
    [customer.province, customer.postalCode].filter(Boolean).join(" "),
  ].filter((line) => String(line || "").trim() !== "");

const renderDetailRowsHtml = (rows) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:16px 0;font-size:14px;line-height:1.6;color:${BRAND.body};">
    ${rows
      .map(
        ([label, value]) => `
      <tr>
        <td style="padding:4px 0;color:${BRAND.muted};width:38%;">${escapeHtml(label)}</td>
        <td style="padding:4px 0;color:${BRAND.ink};">${escapeHtml(value)}</td>
      </tr>`
      )
      .join("")}
  </table>`;

const renderDetailRowsText = (rows) =>
  rows.map(([label, value]) => `${label}: ${value}`);

const buildOrderConfirmationEmail = ({
  customerName,
  order,
  orderUrl = null,
}) => {
  const items = normalizeItems(order.items);
  const orderNumber = order.orderNumber;
  const greetingName = customerName || order.customer?.fullName || "Customer";
  const addressLines = renderAddressText(order.customer || {});
  const isGuest = !order.user;

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Thank you for your order. We have received your order
      <strong style="color:${BRAND.ink};">${escapeHtml(orderNumber)}</strong>
      and will notify you as it moves through delivery.
    </p>
    ${renderItemRowsHtml(items, { showLineTotal: true })}
    ${renderTotalsHtml({
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
    })}
    ${renderAddressHtml(order.customer || {})}
    ${
      isGuest
        ? `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:${BRAND.muted};">
            As a guest checkout, use the private link below to view your order.
            Please do not share this link with anyone.
          </p>`
        : ""
    }
  `;

  const noteHtml = `
    <p style="margin:0;padding-top:20px;border-top:1px solid #f0eeea;font-size:12px;line-height:1.6;color:#9ca3af;">
      This email was sent to ${escapeHtml(order.customer?.email || "")}
      because an order was placed on NexaMart. Keep this email for your records.
    </p>`;

  const text = [
    `Hello ${greetingName},`,
    "",
    `Thank you for your order. We have received your order ${orderNumber} and will notify you as it moves through delivery.`,
    "",
    "Items:",
    ...renderItemsText(items, { showLineTotal: true }),
    "",
    `Subtotal: ${formatMoney(order.subtotal)}`,
    `Delivery fee: ${formatMoney(order.deliveryFee)}`,
    `Total: ${formatMoney(order.total)}`,
    "",
    "Delivery address:",
    ...addressLines,
    "",
    "Payment method: Cash on Delivery",
    ...(isGuest
      ? [
          "",
          "As a guest checkout, use the private link below to view your order. Please do not share this link with anyone.",
        ]
      : []),
    ...(orderUrl ? ["", `View your order: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      `Your NexaMart order ${orderNumber} is confirmed`
    ),
    text,
    html: renderLayout({
      title: "Order confirmed",
      preheader: `Order ${orderNumber} has been received.`,
      heading: "Thank you for your order",
      intro: `Order ${orderNumber} has been received.`,
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your order",
      noteHtml,
    }),
  };
};

const buildOrderShippedEmail = ({
  customerName,
  order,
  items = [],
  orderUrl = null,
}) => {
  const normalizedItems = normalizeItems(items);
  const orderNumber = order.orderNumber;
  const greetingName = customerName || order.customer?.fullName || "Customer";
  const itemCount = normalizedItems.length;
  const itemWord = itemCount === 1 ? "item" : "items";
  const verb = itemCount === 1 ? "has" : "have";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      The following ${itemWord} from order
      <strong style="color:${BRAND.ink};">${escapeHtml(orderNumber)}</strong>
      ${verb} been shipped.
    </p>
    ${renderItemRowsHtml(normalizedItems)}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      We will send you another email once delivery is complete.
    </p>
  `;

  const text = [
    `Hello ${greetingName},`,
    "",
    `The following ${itemWord} from order ${orderNumber} ${verb} been shipped.`,
    "",
    ...renderItemsText(normalizedItems),
    "",
    "We will send you another email once delivery is complete.",
    ...(orderUrl ? ["", `View your order: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      `Your NexaMart order ${orderNumber} has shipped`
    ),
    text,
    html: renderLayout({
      title: "Order shipped",
      preheader: `Order ${orderNumber} is on its way.`,
      heading: "Your order is on its way",
      intro: `Order ${orderNumber} has been shipped.`,
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your order",
    }),
  };
};

const buildOrderDeliveredEmail = ({
  customerName,
  order,
  items = [],
  orderUrl = null,
}) => {
  const normalizedItems = normalizeItems(items);
  const orderNumber = order.orderNumber;
  const greetingName = customerName || order.customer?.fullName || "Customer";
  const itemCount = normalizedItems.length;
  const itemWord = itemCount === 1 ? "item" : "items";
  const verb = itemCount === 1 ? "has" : "have";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      The following ${itemWord} from order
      <strong style="color:${BRAND.ink};">${escapeHtml(orderNumber)}</strong>
      ${verb} been delivered. We hope you enjoy your purchase.
    </p>
    ${renderItemRowsHtml(normalizedItems)}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      If anything is not right with your order, reply to this email and our
      support team will help you.
    </p>
  `;

  const text = [
    `Hello ${greetingName},`,
    "",
    `The following ${itemWord} from order ${orderNumber} ${verb} been delivered. We hope you enjoy your purchase.`,
    "",
    ...renderItemsText(normalizedItems),
    "",
    "If anything is not right with your order, reply to this email and our support team will help you.",
    ...(orderUrl ? ["", `View your order: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      `Your NexaMart order ${orderNumber} has been delivered`
    ),
    text,
    html: renderLayout({
      title: "Order delivered",
      preheader: `Order ${orderNumber} has been delivered.`,
      heading: "Your order has been delivered",
      intro: `Order ${orderNumber} has been delivered.`,
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your order",
    }),
  };
};

const buildOrderCancelledEmail = ({
  customerName,
  order,
  items = [],
  reason = "",
  wholeOrder = false,
  orderUrl = null,
}) => {
  const normalizedItems = normalizeItems(items);
  const orderNumber = order.orderNumber;
  const greetingName = customerName || order.customer?.fullName || "Customer";
  const itemWord = normalizedItems.length === 1 ? "item" : "items";

  const heading = wholeOrder
    ? "Your order has been cancelled"
    : "Items cancelled from your order";

  const intro = wholeOrder
    ? `Order ${orderNumber} has been cancelled.`
    : `Some items from order ${orderNumber} have been cancelled.`;

  const reasonHtml = reason
    ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
        <strong style="color:${BRAND.ink};">Reason:</strong> ${escapeHtml(reason)}
      </p>`
    : "";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      ${
        wholeOrder
          ? `Order <strong style="color:${BRAND.ink};">${escapeHtml(orderNumber)}</strong> has been cancelled.`
          : `The following ${itemWord} from order <strong style="color:${BRAND.ink};">${escapeHtml(orderNumber)}</strong> have been cancelled.`
      }
    </p>
    ${renderItemRowsHtml(normalizedItems)}
    ${reasonHtml}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      If you have any questions about this cancellation, reply to this email
      and our support team will help you.
    </p>
  `;

  const text = [
    `Hello ${greetingName},`,
    "",
    wholeOrder
      ? `Order ${orderNumber} has been cancelled.`
      : `The following ${itemWord} from order ${orderNumber} have been cancelled.`,
    "",
    ...renderItemsText(normalizedItems),
    ...(reason ? ["", `Reason: ${reason}`] : []),
    "",
    "If you have any questions about this cancellation, reply to this email and our support team will help you.",
    ...(orderUrl ? ["", `View your order: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      wholeOrder
        ? `Your NexaMart order ${orderNumber} was cancelled`
        : `Items from your NexaMart order ${orderNumber} were cancelled`
    ),
    text,
    html: renderLayout({
      title: wholeOrder ? "Order cancelled" : "Items cancelled",
      preheader: intro,
      heading,
      intro,
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your order",
    }),
  };
};

const getReturnProductRows = (request) => [
  ["Order number", request.orderNumber],
  ["Product", request.product?.name || request.productName || "Product"],
  ["SKU", request.product?.sku || request.sku || ""],
  ["Quantity", String(Number(request.quantity) || 0)],
];

const buildReturnRequestedEmail = ({
  customerName,
  request,
  orderUrl = null,
}) => {
  const greetingName = customerName || "Customer";
  const rows = [
    ...getReturnProductRows(request),
    ["Reason", request.reason || ""],
    ["Requested amount", formatMoney(request.amount)],
  ];

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      We have received your return request for order
      <strong style="color:${BRAND.ink};">${escapeHtml(request.orderNumber)}</strong>.
      Our team will review it and update you by email.
    </p>
    ${renderDetailRowsHtml(rows)}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      You can follow the status of this request from your account orders page.
    </p>
  `;

  const text = [
    `Hello ${greetingName},`,
    "",
    `We have received your return request for order ${request.orderNumber}. Our team will review it and update you by email.`,
    "",
    ...renderDetailRowsText(rows),
    "",
    "You can follow the status of this request from your account orders page.",
    ...(orderUrl ? ["", `View your orders: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      `Return request received for order ${request.orderNumber}`
    ),
    text,
    html: renderLayout({
      title: "Return request received",
      preheader: `We received your return request for order ${request.orderNumber}.`,
      heading: "We received your return request",
      intro: "Your return request has been submitted for review.",
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your orders",
    }),
  };
};

const buildReturnRejectedEmail = ({
  customerName,
  request,
  orderUrl = null,
}) => {
  const greetingName = customerName || "Customer";
  const rows = [
    ...getReturnProductRows(request),
    ["Review note", request.decisionNote || request.reason || ""],
  ];

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      We reviewed your return request for order
      <strong style="color:${BRAND.ink};">${escapeHtml(request.orderNumber)}</strong>
      and it could not be approved at this time.
    </p>
    ${renderDetailRowsHtml(rows)}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      If you have questions about this decision, reply to this email and our
      support team will help you.
    </p>
  `;

  const text = [
    `Hello ${greetingName},`,
    "",
    `We reviewed your return request for order ${request.orderNumber} and it could not be approved at this time.`,
    "",
    ...renderDetailRowsText(rows),
    "",
    "If you have questions about this decision, reply to this email and our support team will help you.",
    ...(orderUrl ? ["", `View your orders: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      `Update on your return request for order ${request.orderNumber}`
    ),
    text,
    html: renderLayout({
      title: "Return request update",
      preheader: `An update is available for your return request on order ${request.orderNumber}.`,
      heading: "Update on your return request",
      intro: "We have completed the review of your return request.",
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your orders",
    }),
  };
};

const buildReturnRefundedEmail = ({
  customerName,
  request,
  orderUrl = null,
}) => {
  const greetingName = customerName || "Customer";
  const isCustomerReturn = request.source !== "admin";
  const heading = isCustomerReturn
    ? "Your return has been approved"
    : "Your refund has been processed";
  const intro = isCustomerReturn
    ? `Your return request for order ${request.orderNumber} has been approved and your refund has been processed.`
    : `A refund has been processed for order ${request.orderNumber}.`;

  const rows = [
    ...getReturnProductRows(request),
    ["Refund amount", formatMoney(request.refundAmount || request.amount)],
  ];

  if (request.decisionNote) {
    rows.push(["Note", request.decisionNote]);
  }

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      Hello ${escapeHtml(greetingName)},
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.body};">
      ${
        isCustomerReturn
          ? `Your return request for order <strong style="color:${BRAND.ink};">${escapeHtml(request.orderNumber)}</strong> has been approved and your refund has been processed.`
          : `A refund has been processed for order <strong style="color:${BRAND.ink};">${escapeHtml(request.orderNumber)}</strong>.`
      }
    </p>
    ${renderDetailRowsHtml(rows)}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${BRAND.body};">
      For cash-on-delivery orders, our support team will contact you if any
      further details are needed to complete the refund.
    </p>
  `;

  const text = [
    `Hello ${greetingName},`,
    "",
    isCustomerReturn
      ? `Your return request for order ${request.orderNumber} has been approved and your refund has been processed.`
      : `A refund has been processed for order ${request.orderNumber}.`,
    "",
    ...renderDetailRowsText(rows),
    "",
    "For cash-on-delivery orders, our support team will contact you if any further details are needed to complete the refund.",
    ...(orderUrl ? ["", `View your orders: ${orderUrl}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${new Date().getFullYear()} NexaMart. All rights reserved.`,
  ].join("\n");

  return {
    subject: sanitizeSubject(
      isCustomerReturn
        ? `Return approved and refund processed for order ${request.orderNumber}`
        : `Refund processed for order ${request.orderNumber}`
    ),
    text,
    html: renderLayout({
      title: isCustomerReturn ? "Return approved" : "Refund processed",
      preheader: `A refund has been processed for order ${request.orderNumber}.`,
      heading,
      intro,
      bodyHtml,
      ctaUrl: orderUrl,
      ctaLabel: "View your orders",
    }),
  };
};

export {
  buildOrderCancelledEmail,
  buildOrderConfirmationEmail,
  buildOrderDeliveredEmail,
  buildOrderShippedEmail,
  buildReturnRejectedEmail,
  buildReturnRefundedEmail,
  buildReturnRequestedEmail,
};
