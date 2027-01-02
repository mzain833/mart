// Shared primitives for transactional email templates. Keeping brand values
// and escaping in one place guarantees every outgoing email uses the same
// visual identity and never interpolates untrusted text unescaped.

const BRAND = Object.freeze({
  name: "NexaMart",
  gold: "#D8B46A",
  ink: "#111827",
  body: "#374151",
  muted: "#6b7280",
  border: "#e7e5e4",
  background: "#f5f5f4",
});

const HTML_ENTITIES = Object.freeze({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
});

const escapeHtml = (value = "") =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) => HTML_ENTITIES[character]
  );

const MONEY_FORMATTER = new Intl.NumberFormat("en-PK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatMoney = (value) => {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount < 0) {
    return "Rs 0.00";
  }

  return `Rs ${MONEY_FORMATTER.format(amount)}`;
};

const sanitizeEmailSubject = (value) =>
  String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export { BRAND, escapeHtml, formatMoney, sanitizeEmailSubject };
