import {
  randomBytes,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";

import ApiError from "./ApiError.js";
import { HTTP_STATUS } from "../constants/index.js";

// Guest order access tokens are delivered once (checkout response + email).
// Only a SHA-256 hash is stored for lookups; an encrypted copy is kept so the
// token can be replayed to the same guest after a retried request or included
// in later lifecycle emails.

const GUEST_TOKEN_BYTES = 32;

const getEncryptionKey = () => {
  const secret = process.env.JWT_SECRET;

  if (!secret || Buffer.byteLength(secret, "utf8") < 64) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Order security configuration is unavailable."
    );
  }

  return createHmac("sha256", secret)
    .update("nexamart:guest-order-token-encryption:v1")
    .digest();
};

const generateGuestAccessToken = () =>
  randomBytes(GUEST_TOKEN_BYTES).toString("hex");

const hashGuestAccessToken = (token) =>
  createHash("sha256").update(token).digest("hex");

const encryptGuestAccessToken = (token) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);

  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);

  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex"),
  ].join(".");
};

const decryptGuestAccessToken = (encryptedToken) => {
  if (typeof encryptedToken !== "string") return null;

  const [ivHex, authTagHex, ciphertextHex] = encryptedToken.split(".");

  if (
    !ivHex ||
    !authTagHex ||
    !ciphertextHex ||
    ivHex.length !== 24 ||
    authTagHex.length !== 32
  ) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Guest order access credentials could not be recovered."
    );
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(ivHex, "hex")
    );

    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Guest order access credentials could not be recovered."
    );
  }
};

export {
  decryptGuestAccessToken,
  encryptGuestAccessToken,
  generateGuestAccessToken,
  hashGuestAccessToken,
};
