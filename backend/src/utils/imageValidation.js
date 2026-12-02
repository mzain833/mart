
import ApiError from "./ApiError.js";
import { HTTP_STATUS } from "../constants/index.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const MIME_SIGNATURES = {
  "image/jpeg": (buffer) =>
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff,

  "image/png": (buffer) =>
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ),

  "image/webp": (buffer) =>
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP",

  "image/avif": (buffer) => {
    if (
      buffer.length < 16 ||
      buffer.toString("ascii", 4, 8) !== "ftyp"
    ) {
      return false;
    }

    const brands = buffer.toString(
      "ascii",
      8,
      Math.min(buffer.length, 64)
    );

    return /avif|avis/.test(brands);
  },
};

const validateImageFile = (file) => {
  if (!file?.buffer || !Buffer.isBuffer(file.buffer)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid image file."
    );
  }

  if (
    file.buffer.length === 0 ||
    file.buffer.length > MAX_FILE_SIZE
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Image must be between 1 byte and 5 MB."
    );
  }

  const signatureValidator = MIME_SIGNATURES[file.mimetype];

  if (!signatureValidator || !signatureValidator(file.buffer)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid image content or unsupported image format."
    );
  }

  return true;
};

export default validateImageFile;
