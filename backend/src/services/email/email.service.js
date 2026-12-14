
import nodemailer from "nodemailer";

const BRAND = {
  name: "NexaMart",
  gold: "#D8B46A",
};

const escapeHtml = (value = "") =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });

const createTransporter = () => {
  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_SECURE,
    SMTP_USER,
    SMTP_APP_PASSWORD,
  } = process.env;

  if (
    !SMTP_HOST ||
    !SMTP_PORT ||
    !SMTP_USER ||
    !SMTP_APP_PASSWORD
  ) {
    throw new Error("SMTP configuration is incomplete.");
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: SMTP_SECURE === "true",
    auth: {
      user: SMTP_USER,
      pass: SMTP_APP_PASSWORD.replace(/\s/g, ""),
    },
  });
};

const createVerificationHtml = ({ safeName, safeUrl }) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Verify your NexaMart account</title>
</head>
<body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1f2937;background:#ffffff;">
  <main style="max-width:520px;margin:0 auto;">
    <h1 style="font-size:24px;margin-bottom:24px;">
      NEXA<span style="color:${BRAND.gold};">MART</span>
    </h1>

    <h2 style="font-size:20px;">Verify your email address</h2>

    <p>Hello ${safeName},</p>

    <p>
      Thank you for creating your NexaMart account.
      Please verify your email address using the link below.
    </p>

    <p style="margin:28px 0;">
      <a
        href="${safeUrl}"
        style="display:inline-block;padding:13px 24px;background:${BRAND.gold};color:#111827;text-decoration:none;font-weight:bold;border-radius:5px;"
      >
        Verify Email Address
      </a>
    </p>

    <p style="font-size:14px;">
      If the button does not work, copy and paste this URL into your browser:
    </p>

    <p style="font-size:13px;word-break:break-all;">
      <a href="${safeUrl}">${safeUrl}</a>
    </p>

    <p style="font-size:13px;color:#64748b;">
      This verification link expires in 30 minutes.
      If you did not create this account, you can ignore this email.
    </p>

    <p style="font-size:13px;color:#64748b;">
      NexaMart — Secure Shopping. Trusted Experience.
    </p>
  </main>
</body>
</html>
`;

const sendVerificationEmail = async ({
  email,
  fullName,
  verificationUrl,
}) => {
  const transporter = createTransporter();

  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(verificationUrl);
  const fromName = process.env.SMTP_FROM_NAME || BRAND.name;

  const text = [
    `Hello ${fullName},`,
    "",
    "Thank you for creating your NexaMart account.",
    "",
    "Please verify your email address using the link below:",
    verificationUrl,
    "",
    "This verification link expires in 30 minutes.",
    "",
    "If you did not create this account, you can ignore this email.",
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
  ].join("\n");

  await transporter.sendMail({
    from: {
      name: fromName,
      address: process.env.SMTP_USER,
    },
    to: email,
    subject: "Verify your NexaMart account",

    headers: {
      "X-Entity-Ref-ID": `nexamart-verification-${Date.now()}`,
      "X-Auto-Response-Suppress": "All",
      "Precedence": "transactional",
    },

    text,
    html: createVerificationHtml({
      safeName,
      safeUrl,
    }),
  });
};

const createTransactionalHtml = ({ heading, intro, bodyHtml }) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${heading}</title>
</head>
<body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1f2937;background:#ffffff;">
  <main style="max-width:560px;margin:0 auto;">
    <h1 style="font-size:24px;margin-bottom:24px;">
      NEXA<span style="color:${BRAND.gold};">MART</span>
    </h1>

    <h2 style="font-size:20px;">${heading}</h2>

    <p>${intro}</p>

    ${bodyHtml}

    <p style="font-size:13px;color:#64748b;">
      NexaMart — Secure Shopping. Trusted Experience.
    </p>
  </main>
</body>
</html>
`;

const sendTransactionalEmail = async ({
  to,
  subject,
  text,
  html,
  reference,
}) => {
  const transporter = createTransporter();
  const fromName = process.env.SMTP_FROM_NAME || BRAND.name;

  await transporter.sendMail({
    from: {
      name: fromName,
      address: process.env.SMTP_USER,
    },
    to,
    subject,

    headers: {
      "X-Entity-Ref-ID": `nexamart-${reference}-${Date.now()}`,
      "X-Auto-Response-Suppress": "All",
      "Precedence": "transactional",
    },

    text,
    html,
  });
};

const VENDOR_STATUS_COPY = Object.freeze({
  approved: {
    subject: "Your NexaMart vendor account is approved",
    heading: "Vendor account approved",
    message:
      "Your vendor account has been approved. You can now manage your profile, products and orders.",
  },
  rejected: {
    subject: "Your NexaMart vendor application was rejected",
    heading: "Vendor application rejected",
    message:
      "Your vendor application was not approved. You can correct your details and submit the application again.",
  },
  suspended: {
    subject: "Your NexaMart vendor account is suspended",
    heading: "Vendor account suspended",
    message:
      "Your vendor account has been suspended. Product visibility and new orders are paused until it is reinstated.",
  },
});

const sendVendorStatusEmail = async ({
  email,
  fullName,
  businessName,
  status,
  reason = "",
}) => {
  const copy = VENDOR_STATUS_COPY[status];

  if (!copy) return;

  const safeName = escapeHtml(fullName);
  const safeBusiness = escapeHtml(businessName);
  const safeReason = escapeHtml(reason);

  const reasonHtml = safeReason
    ? `<p><strong>Reason:</strong> ${safeReason}</p>`
    : "";

  const bodyHtml = `
    <p>Hello ${safeName},</p>

    <p>
      This update applies to your vendor account
      <strong>${safeBusiness}</strong>.
    </p>

    <p>${copy.message}</p>

    ${reasonHtml}
  `;

  const text = [
    `Hello ${fullName},`,
    "",
    `This update applies to your vendor account ${businessName}.`,
    "",
    copy.message,
    ...(reason ? ["", `Reason: ${reason}`] : []),
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
  ].join("\n");

  await sendTransactionalEmail({
    to: email,
    subject: copy.subject,
    text,
    html: createTransactionalHtml({
      heading: copy.heading,
      intro: "Vendor account update.",
      bodyHtml,
    }),
    reference: `vendor-status-${status}`,
  });
};

const sendVendorNewOrderEmail = async ({
  email,
  fullName,
  businessName,
  orderNumber,
  customerName,
  items = [],
  deliveryMethod,
}) => {
  const safeName = escapeHtml(fullName);
  const safeBusiness = escapeHtml(businessName);
  const safeOrderNumber = escapeHtml(orderNumber);
  const safeCustomerName = escapeHtml(customerName);
  const safeDeliveryMethod = escapeHtml(deliveryMethod || "standard");

  const itemRows = items
    .map(
      (item) => `
        <tr>
          <td style="padding:6px 0;">${escapeHtml(item.name)}</td>
          <td style="padding:6px 0;text-align:right;">
            ${Number(item.quantity) || 0}
          </td>
        </tr>
      `
    )
    .join("");

  const bodyHtml = `
    <p>Hello ${safeName},</p>

    <p>
      A new order <strong>${safeOrderNumber}</strong> includes items
      from <strong>${safeBusiness}</strong>.
    </p>

    <table style="width:100%;border-collapse:collapse;margin:16px 0;">
      <thead>
        <tr>
          <th style="text-align:left;border-bottom:1px solid #e5e7eb;padding:6px 0;">
            Item
          </th>
          <th style="text-align:right;border-bottom:1px solid #e5e7eb;padding:6px 0;">
            Quantity
          </th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
      </tbody>
    </table>

    <p>Customer: ${safeCustomerName}</p>
    <p>Delivery method: ${safeDeliveryMethod}</p>
    <p>Please prepare these items for fulfillment.</p>
  `;

  const text = [
    `Hello ${fullName},`,
    "",
    `A new order ${orderNumber} includes items from ${businessName}.`,
    "",
    ...items.map(
      (item) =>
        `- ${item.name} x${Number(item.quantity) || 0}`
    ),
    "",
    `Customer: ${customerName}`,
    `Delivery method: ${deliveryMethod || "standard"}`,
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
  ].join("\n");

  await sendTransactionalEmail({
    to: email,
    subject: `New NexaMart order ${orderNumber}`,
    text,
    html: createTransactionalHtml({
      heading: "New order received",
      intro: "A new order is ready for fulfillment.",
      bodyHtml,
    }),
    reference: "vendor-new-order",
  });
};

const sendVendorPayoutEmail = async ({
  email,
  fullName,
  businessName,
  amount,
  currency,
  method,
  externalReference,
}) => {
  const safeName = escapeHtml(fullName);
  const safeBusiness = escapeHtml(businessName);
  const safeCurrency = escapeHtml(currency || "PKR");
  const safeMethod = escapeHtml(method);
  const safeReference = escapeHtml(externalReference);
  const formattedAmount = Number(amount).toFixed(2);

  const bodyHtml = `
    <p>Hello ${safeName},</p>

    <p>
      A payout has been recorded for <strong>${safeBusiness}</strong>.
    </p>

    <p>
      Amount:
      <strong>${safeCurrency} ${formattedAmount}</strong><br />
      Method: ${safeMethod}<br />
      Reference: ${safeReference}
    </p>
  `;

  const text = [
    `Hello ${fullName},`,
    "",
    `A payout has been recorded for ${businessName}.`,
    "",
    `Amount: ${currency || "PKR"} ${formattedAmount}`,
    `Method: ${method}`,
    `Reference: ${externalReference}`,
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
  ].join("\n");

  await sendTransactionalEmail({
    to: email,
    subject: `Payout recorded for ${businessName}`,
    text,
    html: createTransactionalHtml({
      heading: "Payout recorded",
      intro: "Your vendor payout has been recorded.",
      bodyHtml,
    }),
    reference: "vendor-payout",
  });
};

const emailService = {
  sendVerificationEmail,
  sendVendorStatusEmail,
  sendVendorNewOrderEmail,
  sendVendorPayoutEmail,
};

export default emailService;