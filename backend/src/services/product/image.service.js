
import getCloudinary from "../../config/cloudinary.js";
import validateImageFile from "../../utils/imageValidation.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const CLOUDINARY_FOLDER = "nexamart/products";
const MAX_FILES = 8;

const uploadSingleImage = (file) => {
  validateImageFile(file);

  const cloudinaryClient = getCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinaryClient.uploader.upload_stream(
      {
        folder: CLOUDINARY_FOLDER,
        resource_type: "image",

        allowed_formats: ["jpg", "jpeg", "png", "webp", "avif"],

        use_filename: false,
        unique_filename: true,
        overwrite: false,

        quality: "auto",
        fetch_format: "auto",
      },
      (error, result) => {
        if (error) {
          console.error("Cloudinary upload failed:", {
            message: error.message,
            httpCode: error.http_code,
          });

          return reject(error);
        }

        if (!result?.secure_url || !result?.public_id) {
          return reject(
            new Error("Invalid Cloudinary upload response.")
          );
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    stream.on("error", reject);
    stream.end(file.buffer);
  });
};

const deleteProductImages = async (images = []) => {
  const publicIds = [
    ...new Set(
      images
        .map((image) => image?.publicId)
        .filter(
          (publicId) =>
            typeof publicId === "string" &&
            publicId.trim().length > 0
        )
    ),
  ];

  if (!publicIds.length) {
    return { deleted: 0, failed: 0 };
  }

  const cloudinaryClient = getCloudinary();

  const results = await Promise.allSettled(
    publicIds.map((publicId) =>
      cloudinaryClient.uploader.destroy(publicId, {
        resource_type: "image",
        invalidate: true,
      })
    )
  );

  let deleted = 0;
  let failed = 0;

  results.forEach((result, index) => {
    if (
      result.status === "fulfilled" &&
      ["ok", "not found"].includes(result.value?.result)
    ) {
      deleted += 1;
      return;
    }

    failed += 1;

    console.error("Cloudinary image cleanup failed:", {
      publicId: publicIds[index],
      error:
        result.status === "rejected"
          ? result.reason?.message
          : result.value?.result,
    });
  });

  return { deleted, failed };
};

// Best-effort cleanup for images that are no longer referenced by a product
// or its staged revision. Database writes must not fail because Cloudinary
// cleanup failed.
const deleteRemovedImages = async (before, after) => {
  const removedPublicIds = [...before].filter(
    (publicId) => !after.has(publicId)
  );

  if (removedPublicIds.length === 0) {
    return { removed: 0, deleted: 0, failed: 0 };
  }

  try {
    const result = await deleteProductImages(
      removedPublicIds.map((publicId) => ({ publicId }))
    );

    if (result.failed > 0) {
      console.error("Cloudinary image cleanup incomplete:", {
        removed: removedPublicIds.length,
        failed: result.failed,
      });
    }

    return {
      removed: removedPublicIds.length,
      ...result,
    };
  } catch (error) {
    console.error(
      "Cloudinary image cleanup failed:",
      error?.message
    );

    return {
      removed: removedPublicIds.length,
      deleted: 0,
      failed: removedPublicIds.length,
    };
  }
};

const uploadProductImages = async (files = []) => {
  if (!Array.isArray(files) || files.length === 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "At least one image file is required."
    );
  }

  if (files.length > MAX_FILES) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `You can upload a maximum of ${MAX_FILES} images.`
    );
  }

  const uploadedImages = [];

  try {
    for (const file of files) {
      const image = await uploadSingleImage(file);
      uploadedImages.push(image);
    }

    return uploadedImages;
  } catch (error) {
    const rollback = await deleteProductImages(uploadedImages);

    if (rollback.failed > 0) {
      console.error("Cloudinary upload rollback incomplete:", rollback);
    }

    throw error;
  }
};

const imageService = {
  uploadProductImages,
  deleteProductImages,
  deleteRemovedImages,
};

export default imageService;
