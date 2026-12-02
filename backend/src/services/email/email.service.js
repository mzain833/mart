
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

const emailService = {
  sendVerificationEmail,
};

export default emailService;
