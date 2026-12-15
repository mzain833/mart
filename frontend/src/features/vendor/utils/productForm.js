export const MAX_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const IMAGE_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");

export const PRODUCT_FIELD_ORDER = Object.freeze([
  "name",
  "sku",
  "categoryId",
  "description",
  "price",
  "compareAtPrice",
  "stock",
  "images",
  "badge",
]);

/**
 * Screens the chosen files against the same limits the API enforces.
 * Returns the accepted files plus human readable rejections.
 */
export const screenImageFiles = (files, existingCount = 0) => {
  const accepted = [];
  const errors = [];
  let slots = Math.max(MAX_IMAGES - existingCount, 0);

  for (const file of Array.from(files || [])) {
    if (!IMAGE_TYPES.includes(file.type)) {
      errors.push(`${file.name} is not a supported image format.`);
      continue;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      errors.push(`${file.name} is larger than 5 MB.`);
      continue;
    }

    if (slots <= 0) {
      errors.push(`You can add up to ${MAX_IMAGES} images.`);
      break;
    }

    accepted.push(file);
    slots -= 1;
  }

  return { accepted, errors };
};

const parseNumber = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") {
    return Number.NaN;
  }

  return Number(value);
};

/**
 * Client mirror of the product schema so vendors get feedback before the API.
 * Returns {} when everything is valid.
 */
export const validateProductValues = (values, { isEdit, imageCount }) => {
  const errors = {};
  const name = values.name.trim();

  if (name.length < 2) {
    errors.name = "Enter at least 2 characters.";
  } else if (name.length > 160) {
    errors.name = "Use 160 characters or fewer.";
  }

  if (!isEdit) {
    const sku = values.sku.trim();

    if (sku.length < 3) {
      errors.sku = "SKU needs at least 3 characters.";
    } else if (sku.length > 40) {
      errors.sku = "SKU can be at most 40 characters.";
    }
  }

  if (!values.categoryId) {
    errors.categoryId = "Choose a category for this product.";
  }

  const description = values.description.trim();

  if (description.length < 10) {
    errors.description = "Write at least 10 characters.";
  } else if (description.length > 3000) {
    errors.description = "Use 3000 characters or fewer.";
  }

  const price = parseNumber(values.price);

  if (!Number.isFinite(price) || price < 0) {
    errors.price = "Enter a valid price of 0 or more.";
  }

  const compareAtPrice =
    String(values.compareAtPrice ?? "").trim() === ""
      ? null
      : parseNumber(values.compareAtPrice);

  if (compareAtPrice !== null) {
    if (!Number.isFinite(compareAtPrice) || compareAtPrice < 0) {
      errors.compareAtPrice = "Enter a valid price of 0 or more.";
    } else if (Number.isFinite(price) && compareAtPrice <= price) {
      errors.compareAtPrice =
        "The compare-at price must be higher than the selling price.";
    }
  }

  const stock = parseNumber(values.stock);

  if (!Number.isInteger(stock) || stock < 0) {
    errors.stock = "Stock must be a whole number of 0 or more.";
  }

  if (values.badge.trim().length > 60) {
    errors.badge = "Use 60 characters or fewer.";
  }

  if (imageCount < 1) {
    errors.images = "Add at least one product image.";
  }

  return errors;
};

/**
 * Builds the JSON body the API expects. Image fields are merged by the page
 * after uploading any local files.
 */
export const buildProductPayload = ({ values, categories, isEdit }) => {
  const category = categories.find(
    (item) => item._id === values.categoryId
  );
  const price = parseNumber(values.price);
  const stock = parseNumber(values.stock);
  const trimmedCompareAt = String(values.compareAtPrice ?? "").trim();

  const payload = {
    name: values.name.trim(),
    description: values.description.trim(),
    price,
    compareAtPrice:
      trimmedCompareAt === "" ? null : parseNumber(values.compareAtPrice),
    stock,
    badge: values.badge.trim() || null,
    isNewArrival: Boolean(values.isNewArrival),
    bestSeller: Boolean(values.bestSeller),
  };

  if (category) {
    payload.categoryId = category._id;
    payload.category = category.name;
  }

  if (isEdit) {
    payload.isActive = Boolean(values.isActive);
  } else {
    payload.sku = values.sku.trim().toUpperCase();
  }

  return payload;
};

/**
 * Update schemas are strict, and the API stages a review whenever sensitive
 * fields are present. Sending only what actually changed keeps price or stock
 * edits live and avoids replacing a review that is already queued.
 */
export const pickChangedFields = (payload, saved) => {
  const changed = {};

  const compare = (field, incoming, existing, numeric = false) => {
    const isDifferent = numeric
      ? Number(incoming) !== Number(existing)
      : incoming !== existing;

    if (isDifferent) changed[field] = incoming;
  };

  compare("name", payload.name, saved.name);
  compare("description", payload.description, saved.description);
  compare("price", payload.price, saved.price, true);
  compare("stock", payload.stock, saved.stock, true);
  compare("compareAtPrice", payload.compareAtPrice, saved.compareAtPrice ?? null);
  compare("badge", payload.badge, saved.badge ?? null);
  compare("isNewArrival", payload.isNewArrival, Boolean(saved.isNewArrival));
  compare("bestSeller", payload.bestSeller, Boolean(saved.bestSeller));
  compare("isActive", payload.isActive, saved.isActive !== false);

  if (
    payload.categoryId &&
    payload.categoryId !== String(saved.categoryId ?? "")
  ) {
    changed.categoryId = payload.categoryId;
    changed.category = payload.category;
  }

  return changed;
};

export const getFirstErrorField = (errors) =>
  PRODUCT_FIELD_ORDER.find((field) => errors[field]) || null;
