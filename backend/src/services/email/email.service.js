
import nodemailer from "nodemailer";

import logger from "../../utils/logger.js";
import {
  BRAND,
  escapeHtml,
  sanitizeEmailSubject,
} from "./email.shared.js";

const FREE_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
]);

const LOCAL_URL_PATTERN =
  /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i;

const getFromAddress = () =>
  process.env.SMTP_FROM_EMAIL?.trim() ||
  process.env.SMTP_USER?.trim() ||
  "";

let deliverabilityCheckDone = false;

const warnAboutDeliverabilityConfig = () => {
  if (deliverabilityCheckDone) return;

  deliverabilityCheckDone = true;

  const senderAddress = getFromAddress();
  const senderDomain = senderAddress.includes("@")
    ? senderAddress.split("@").pop().toLowerCase()
    : "";

  if (FREE_MAIL_DOMAINS.has(senderDomain)) {
    logger.warn(
      "SMTP is sending from a free mailbox provider. Configure SMTP_FROM_EMAIL on a verified custom domain with SPF, DKIM and DMARC records for reliable inbox delivery.",
      { senderDomain }
    );
  }

  const clientUrl = process.env.CLIENT_URL?.trim() || "";

  if (LOCAL_URL_PATTERN.test(clientUrl)) {
    logger.warn(
      "CLIENT_URL points to a local address. Email links will not work on other devices and mailbox providers may flag them as suspicious. Set CLIENT_URL to the public HTTPS site URL for production.",
      { nodeEnv: process.env.NODE_ENV || "development" }
    );
  }
};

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

  const port = Number(SMTP_PORT);
  const secure = String(SMTP_SECURE).toLowerCase() === "true";
  const requireTls =
    !secure &&
    String(process.env.SMTP_REQUIRE_TLS ?? "true")
      .toLowerCase() !== "false";

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure,
    ...(requireTls ? { requireTLS: true } : {}),
    tls: {
      minVersion: "TLSv1.2",
    },
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    auth: {
      user: SMTP_USER,
      pass: SMTP_APP_PASSWORD.replace(/\s/g, ""),
    },
  });
};

const getMailHeaders = () => ({
  "Auto-Submitted": "auto-generated",
  "X-Auto-Response-Suppress": "All",
});

const sendMail = async ({ to, subject, text, html }) => {
  warnAboutDeliverabilityConfig();

  const transporter = createTransporter();
  const fromName = process.env.SMTP_FROM_NAME || BRAND.name;
  const replyTo = process.env.SMTP_REPLY_TO?.trim();

  await transporter.sendMail({
    from: {
      name: fromName,
      address: getFromAddress(),
    },
    to,
    ...(replyTo ? { replyTo } : {}),
    subject,
    headers: getMailHeaders(),
    text,
    html,
  });
};

const createVerificationHtml = ({ safeName, safeUrl, safeEmail }) => {
  const year = new Date().getFullYear();

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>Verify your NexaMart account</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    Confirm your email address to activate your NexaMart account.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f5f4;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e7e5e4;border-radius:10px;">
          <tr>
            <td style="padding:32px 32px 24px;">
              <p style="margin:0 0 24px;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:0.18em;color:#111827;">
                NEXA<span style="color:${BRAND.gold};">MART</span>
              </p>

              <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827;">
                Verify your email address
              </h1>

              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">
                Hello ${safeName},
              </p>

              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">
                Thank you for creating your NexaMart account. Confirm this
                email address to activate your account and sign in.
              </p>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0;">
                <tr>
                  <td style="border-radius:6px;background-color:${BRAND.gold};">
                    <a
                      href="${safeUrl}"
                      style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:bold;color:#111827;text-decoration:none;border-radius:6px;"
                    >
                      Verify email address
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#4b5563;">
                If the button does not work, copy and paste this link into your browser:
              </p>

              <p style="margin:0 0 24px;font-size:12px;line-height:1.6;word-break:break-all;">
                <a href="${safeUrl}" style="color:#8a6a1f;">${safeUrl}</a>
              </p>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#6b7280;">
                This verification link expires in 30 minutes. If you did not
                create this account, you can safely ignore this email.
              </p>

              <p style="margin:0;padding-top:20px;border-top:1px solid #f0eeea;font-size:12px;line-height:1.6;color:#9ca3af;">
                This email was sent to
                <span style="color:#6b7280;">${safeEmail}</span>
                because a NexaMart account was created with this address.
              </p>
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
</html>
`;
};

const sendVerificationEmail = async ({
  email,
  fullName,
  verificationUrl,
}) => {
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(verificationUrl);
  const safeEmail = escapeHtml(email);
  const year = new Date().getFullYear();

  const text = [
    `Hello ${fullName},`,
    "",
    "Thank you for creating your NexaMart account. Confirm this email address to activate your account and sign in.",
    "",
    "Verify your email address using the link below:",
    verificationUrl,
    "",
    "This verification link expires in 30 minutes.",
    "",
    "If you did not create this account, you can safely ignore this email.",
    "",
    `This email was sent to ${email} because a NexaMart account was created with this address.`,
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
    `© ${year} NexaMart. All rights reserved.`,
  ].join("\n");

  await sendMail({
    to: email,
    subject: "Verify your NexaMart email address",
    text,
    html: createVerificationHtml({
      safeName,
      safeUrl,
      safeEmail,
    }),
  });
};

const createPasswordResetHtml = ({ safeName, safeUrl, safeEmail }) => {
  const year = new Date().getFullYear();

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>Reset your NexaMart password</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    Use this secure link to reset your NexaMart password.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f5f4;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e7e5e4;border-radius:10px;">
          <tr>
            <td style="padding:32px 32px 24px;">
              <p style="margin:0 0 24px;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:0.18em;color:#111827;">
                NEXA<span style="color:${BRAND.gold};">MART</span>
              </p>

              <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827;">
                Reset your password
              </h1>

              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">
                Hello ${safeName},
              </p>

              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">
                We received a request to reset the password for your NexaMart
                account. Use the button below to choose a new password.
              </p>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0;">
                <tr>
                  <td style="border-radius:6px;background-color:${BRAND.gold};">
                    <a
                      href="${safeUrl}"
                      style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:bold;color:#111827;text-decoration:none;border-radius:6px;"
                    >
                      Reset password
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#4b5563;">
                If the button does not work, copy and paste this link into your browser:
              </p>

              <p style="margin:0 0 24px;font-size:12px;line-height:1.6;word-break:break-all;">
                <a href="${safeUrl}" style="color:#8a6a1f;">${safeUrl}</a>
              </p>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#6b7280;">
                This password reset link expires in 30 minutes and can only be
                used once. If you did not request a password reset, you can
                safely ignore this email - your password will not change.
              </p>

              <p style="margin:0;padding-top:20px;border-top:1px solid #f0eeea;font-size:12px;line-height:1.6;color:#9ca3af;">
                This email was sent to
                <span style="color:#6b7280;">${safeEmail}</span>
                because a password reset was requested for a NexaMart account
                with this address.
              </p>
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
</html>
`;
};

const sendPasswordResetEmail = async ({
  email,
  fullName,
  resetUrl,
}) => {
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(resetUrl);
  const safeEmail = escapeHtml(email);

  const text = [
    `Hello ${fullName},`,
    "",
    "We received a request to reset the password for your NexaMart account.",
    "",
    "Choose a new password using the link below:",
    resetUrl,
    "",
    "This password reset link expires in 30 minutes and can only be used once.",
    "",
    "If you did not request a password reset, you can safely ignore this email - your password will not change.",
    "",
    `This email was sent to ${email} because a password reset was requested for a NexaMart account with this address.`,
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
  ].join("\n");

  await sendMail({
    to: email,
    subject: "Reset your NexaMart password",
    text,
    html: createPasswordResetHtml({
      safeName,
      safeUrl,
      safeEmail,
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
}) => {
  await sendMail({
    to,
    subject: sanitizeEmailSubject(subject),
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
  });
};

const PAYOUT_ACCOUNT_METHOD_LABELS = Object.freeze({
  bank_transfer: "Bank transfer",
  easypaisa: "Easypaisa",
  jazzcash: "JazzCash",
});

const formatPayoutMethodLabel = (method) =>
  PAYOUT_ACCOUNT_METHOD_LABELS[method] || String(method || "").trim();

const sendVendorPayoutAccountUpdatedEmail = async ({
  email,
  fullName,
  businessName,
  action = "updated",
  method = "",
  maskedAccountNumber = "",
  verificationStatus = "unverified",
}) => {
  const safeName = escapeHtml(fullName);
  const safeBusiness = escapeHtml(businessName);
  const methodLabel = formatPayoutMethodLabel(method);
  const safeMethod = escapeHtml(methodLabel);
  const safeMasked = escapeHtml(maskedAccountNumber);
  const safeStatus = escapeHtml(verificationStatus);
  const actionLabel =
    action === "verified"
      ? "verified"
      : action === "unverified"
        ? "marked unverified"
        : "updated";

  const bodyHtml = `
    <p>Hello ${safeName},</p>

    <p>
      The payout account for <strong>${safeBusiness}</strong> has been
      <strong>${escapeHtml(actionLabel)}</strong>.
    </p>

    <p>
      Method: ${safeMethod || "&mdash;"}<br />
      Account: ${safeMasked || "&mdash;"}<br />
      Verification status: <strong>${safeStatus}</strong>
    </p>

    <p>
      If you did not make this change, contact NexaMart support immediately.
    </p>
  `;

  const text = [
    `Hello ${fullName},`,
    "",
    `The payout account for ${businessName} has been ${actionLabel}.`,
    "",
    `Method: ${methodLabel || "-"}`,
    `Account: ${maskedAccountNumber || "-"}`,
    `Verification status: ${verificationStatus}`,
    "",
    "If you did not make this change, contact NexaMart support immediately.",
    "",
    "NexaMart",
    "Secure Shopping. Trusted Experience.",
  ].join("\n");

  await sendTransactionalEmail({
    to: email,
    subject: `Payout account ${actionLabel} for ${businessName}`,
    text,
    html: createTransactionalHtml({
      heading: `Payout account ${actionLabel}`,
      intro: "A security update was made to your vendor payout details.",
      bodyHtml,
    }),
  });
};

const emailService = {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendTransactionalEmail,
  sendVendorStatusEmail,
  sendVendorNewOrderEmail,
  sendVendorPayoutEmail,
  sendVendorPayoutAccountUpdatedEmail,
};

export default emailService;