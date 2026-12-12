// A revision is created when a vendor changes content that shoppers rely on.
// Price, stock, badges and visibility are operational fields that can change
// immediately, while editorial fields need a fresh review.
const REVISION_SENSITIVE_FIELDS = Object.freeze([
  "name",
  "description",
  "image",
  "images",
  "category",
  "categoryId",
]);

const toIdString = (value) =>
  value === null || value === undefined ? "" : String(value);

const normalizeImages = (images = []) =>
  [...(Array.isArray(images) ? images : [])]
    .map(
      (image) =>
        `${image?.url ?? ""}::${image?.publicId ?? ""}`
    )
    .sort()
    .join("|");

const hasSensitiveProductChanges = (product, changes = {}) => {
  if (
    changes.name !== undefined &&
    changes.name !== product.name
  ) {
    return true;
  }

  if (
    changes.description !== undefined &&
    changes.description !== product.description
  ) {
    return true;
  }

  if (
    changes.image !== undefined &&
    changes.image !== product.image
  ) {
    return true;
  }

  if (
    changes.images !== undefined &&
    normalizeImages(changes.images) !==
      normalizeImages(product.images)
  ) {
    return true;
  }

  if (
    changes.category !== undefined &&
    changes.category !== product.category
  ) {
    return true;
  }

  if (
    changes.categoryId !== undefined &&
    toIdString(changes.categoryId) !==
      toIdString(product.categoryId)
  ) {
    return true;
  }

  return false;
};

const hasSensitiveProductInput = (changes = {}) =>
  REVISION_SENSITIVE_FIELDS.some(
    (field) => changes[field] !== undefined
  );

const getImagePublicIds = (images = []) =>
  new Set(
    (Array.isArray(images) ? images : [])
      .map((image) => image?.publicId)
      .filter(
        (publicId) =>
          typeof publicId === "string" &&
          publicId.trim().length > 0
      )
  );

// Images referenced by either the live product or a staged revision must be
// kept. Anything else can be removed from Cloudinary after the write.
const collectReferencedImagePublicIds = (product) => {
  const publicIds = getImagePublicIds(product?.images);

  for (const publicId of getImagePublicIds(
    product?.pendingRevision?.images
  )) {
    publicIds.add(publicId);
  }

  return publicIds;
};

export {
  REVISION_SENSITIVE_FIELDS,
  normalizeImages,
  hasSensitiveProductChanges,
  hasSensitiveProductInput,
  getImagePublicIds,
  collectReferencedImagePublicIds,
};
