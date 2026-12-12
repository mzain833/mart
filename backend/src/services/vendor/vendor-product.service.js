import mongoose from "mongoose";

import Product from "../../models/product/Product.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { createSlug } from "../../utils/slug.js";
import {
  REVISION_SENSITIVE_FIELDS,
  hasSensitiveProductChanges,
  hasSensitiveProductInput,
  collectReferencedImagePublicIds,
} from "../../utils/productRevision.js";
import {
  handleDatabaseError,
  resolveCategory,
} from "../product/product.service.js";
import imageService from "../product/image.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;
const MAX_SLUG_LENGTH = 160;

const APPROVAL_FILTERS = Object.freeze([
  "all",
  "pending",
  "approved",
  "rejected",
]);

const SORT_OPTIONS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  name_asc: { name: 1, _id: 1 },
  name_desc: { name: -1, _id: -1 },
  stock_asc: { stock: 1, _id: 1 },
  stock_desc: { stock: -1, _id: -1 },
});

const throwBadRequest = (message) => {
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, message);
};

const assertObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    throwBadRequest(`Invalid ${label}.`);
  }
};

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseInteger = (value, field, { min, max }) => {
  const normalizedValue = String(value);

  if (!/^\d+$/.test(normalizedValue)) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  const parsed = Number(normalizedValue);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < min ||
    parsed > max
  ) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  return parsed;
};

const normalizeVendorProductQuery = (query = {}) => {
  const allowedFields = new Set([
    "search",
    "status",
    "category",
    "sort",
    "page",
    "limit",
  ]);

  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throwBadRequest(`Unsupported query parameter: ${field}.`);
    }
  }

  if (
    query.search !== undefined &&
    typeof query.search !== "string"
  ) {
    throwBadRequest("Search must be a valid string.");
  }

  if (
    query.category !== undefined &&
    typeof query.category !== "string"
  ) {
    throwBadRequest("Category must be a valid string.");
  }

  const search = query.search?.trim();
  const category = query.category?.trim();
  const status = query.status ?? "all";

  if (search && search.length > MAX_SEARCH_LENGTH) {
    throwBadRequest("Search query is too long.");
  }

  if (query.category !== undefined && !category) {
    throwBadRequest("Category cannot be empty.");
  }

  if (!APPROVAL_FILTERS.includes(status)) {
    throwBadRequest("Invalid product approval status filter.");
  }

  const sort = query.sort ?? "newest";

  if (
    typeof sort !== "string" ||
    !Object.hasOwn(SORT_OPTIONS, sort)
  ) {
    throwBadRequest("Invalid product sorting option.");
  }

  const page =
    query.page === undefined
      ? DEFAULT_PAGE
      : parseInteger(query.page, "Page", {
          min: 1,
          max: 1000000,
        });

  const limit =
    query.limit === undefined
      ? DEFAULT_LIMIT
      : parseInteger(query.limit, "Limit", {
          min: 1,
          max: MAX_LIMIT,
        });

  return {
    search,
    category,
    status,
    sort,
    page,
    limit,
  };
};

const generateUniqueProductSlug = async (
  name,
  excludedProductId = null
) => {
  const baseSlug = createSlug(name)
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");

  if (!baseSlug) {
    throwBadRequest(
      "Product name must contain at least one English letter or number."
    );
  }

  let slug = baseSlug;
  let suffix = 1;

  while (
    await Product.exists({
      slug,
      ...(excludedProductId
        ? { _id: { $ne: excludedProductId } }
        : {}),
    })
  ) {
    suffix += 1;

    const suffixValue = `-${suffix}`;
    slug = `${baseSlug.slice(
      0,
      MAX_SLUG_LENGTH - suffixValue.length
    )}${suffixValue}`;
  }

  return slug;
};

const cleanupRemovedImages = async (before, after) => {
  await imageService.deleteRemovedImages(before, after);
};

const getVendorProducts = async (vendorId, query = {}) => {
  assertObjectId(vendorId, "vendor ID");

  const {
    search,
    category,
    status,
    sort,
    page,
    limit,
  } = normalizeVendorProductQuery(query);

  const filter = { vendorId };

  if (status !== "all") {
    filter.approvalStatus = status;
  }

  if (search) {
    const searchRegex = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { name: searchRegex },
      { sku: searchRegex },
    ];
  }

  if (category) {
    if (mongoose.isValidObjectId(category)) {
      filter.categoryId = category;
    } else {
      filter.category = {
        $regex: `^${escapeRegex(category)}$`,
        $options: "i",
      };
    }
  }

  const skip = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort(SORT_OPTIONS[sort])
      .skip(skip)
      .limit(limit)
      .lean(),

    Product.countDocuments(filter),
  ]);

  return {
    products,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

const getVendorProductById = async (vendorId, productId) => {
  assertObjectId(vendorId, "vendor ID");
  assertObjectId(productId, "product ID");

  const product = await Product.findOne({
    _id: productId,
    vendorId,
  }).lean();

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  return product;
};

const MAX_SLUG_ATTEMPTS = 3;

const createVendorProduct = async ({ vendorId, values }) => {
  assertObjectId(vendorId, "vendor ID");

  const categoryValues = await resolveCategory(values);

  const images = values.images ?? [];
  const image = images.length > 0 ? images[0].url : values.image;

  let lastError;

  // Slugs are generated from the name. If two vendors submit a similarly
  // named product at the same time, retry with the next available suffix.
  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    try {
      const slug = await generateUniqueProductSlug(values.name);

      return await Product.create({
        ...values,
        ...categoryValues,
        slug,
        image,
        vendorId,
        approvalStatus: "pending",
        isActive: true,
      });
    } catch (error) {
      const isSlugConflict =
        error?.code === 11000 &&
        Boolean(error?.keyPattern?.slug);

      if (!isSlugConflict || attempt === MAX_SLUG_ATTEMPTS) {
        lastError = error;
        break;
      }
    }
  }

  handleDatabaseError(lastError);
};

const buildRevisionSnapshot = ({
  product,
  existingRevision,
  changes,
  sensitiveChanges,
}) => {
  // A pending revision is the working copy, so later edits build on it.
  // A rejected revision was never published: restart from live content.
  const base =
    existingRevision?.status === "pending"
      ? existingRevision
      : {
          name: product.name,
          slug: product.slug,
          category: product.category,
          categoryId: product.categoryId,
          image: product.image,
          images: product.images,
          badge: product.badge,
          description: product.description,
        };

  const content = {
    name: sensitiveChanges.name ?? base.name,
    category: sensitiveChanges.category ?? base.category,
    categoryId:
      sensitiveChanges.categoryId === undefined
        ? base.categoryId
        : sensitiveChanges.categoryId,
    image: sensitiveChanges.image ?? base.image,
    images: sensitiveChanges.images ?? base.images,
    badge: changes.badge ?? base.badge ?? null,
    description:
      sensitiveChanges.description ?? base.description,
  };

  return {
    content,
    isExistingPending:
      existingRevision?.status === "pending",
  };
};

const stageRevision = async ({
  product,
  changes,
  userId,
}) => {
  const existingRevision = product.pendingRevision;

  const sensitiveChanges = {};

  for (const field of REVISION_SENSITIVE_FIELDS) {
    if (changes[field] !== undefined) {
      sensitiveChanges[field] = changes[field];
    }
  }

  const mainChanges = { ...changes };

  for (const field of REVISION_SENSITIVE_FIELDS) {
    delete mainChanges[field];
  }

  Object.assign(product, mainChanges);

  const { content, isExistingPending } =
    buildRevisionSnapshot({
      product,
      existingRevision,
      changes,
      sensitiveChanges,
    });

  let slug;

  if (isExistingPending) {
    slug =
      sensitiveChanges.name !== undefined &&
      content.name !== existingRevision.name
        ? await generateUniqueProductSlug(
            content.name,
            product._id
          )
        : existingRevision.slug;
  } else {
    slug =
      content.name === product.name
        ? product.slug
        : await generateUniqueProductSlug(
            content.name,
            product._id
          );
  }

  const revisionNumber = existingRevision
    ? isExistingPending
      ? existingRevision.revisionNumber
      : existingRevision.revisionNumber + 1
    : 1;

  product.pendingRevision = {
    ...content,
    slug,
    images: content.images ?? [],
    revisionNumber,
    status: "pending",
    submittedBy: isExistingPending
      ? existingRevision.submittedBy
      : userId,
    submittedAt: isExistingPending
      ? existingRevision.submittedAt
      : new Date(),
    reviewedBy: null,
    reviewedAt: null,
    reviewReason: "",
  };
};

const updateVendorProduct = async ({
  vendorId,
  userId,
  productId,
  values,
}) => {
  assertObjectId(vendorId, "vendor ID");
  assertObjectId(productId, "product ID");
  assertObjectId(userId, "user ID");

  const product = await Product.findOne({
    _id: productId,
    vendorId,
  });

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  const changes = { ...values };
  delete changes.vendorId;

  if (
    changes.categoryId !== undefined ||
    changes.category !== undefined
  ) {
    Object.assign(changes, await resolveCategory(changes));
  }

  if (changes.images !== undefined) {
    changes.image = changes.images[0].url;
  }

  const updatedPrice =
    changes.price !== undefined ? changes.price : product.price;
  const updatedCompareAtPrice =
    changes.compareAtPrice !== undefined
      ? changes.compareAtPrice
      : product.compareAtPrice;

  if (
    updatedCompareAtPrice !== null &&
    updatedCompareAtPrice !== undefined &&
    updatedCompareAtPrice <= updatedPrice
  ) {
    throwBadRequest(
      "Compare-at price must be greater than the selling price."
    );
  }

  const beforeImageIds =
    collectReferencedImagePublicIds(product);

  const shouldStageRevision =
    product.approvalStatus === "approved" &&
    hasSensitiveProductInput(changes) &&
    (Boolean(product.pendingRevision) ||
      hasSensitiveProductChanges(product, changes));

  if (shouldStageRevision) {
    await stageRevision({ product, changes, userId });
  } else {
    if (
      changes.name !== undefined &&
      changes.name !== product.name
    ) {
      changes.slug = await generateUniqueProductSlug(
        changes.name,
        product._id
      );
    }

    Object.assign(product, changes);

    if (product.approvalStatus === "rejected") {
      // Editing a rejected product is the resubmission step. Avoid a second
      // vendor-visible endpoint for a workflow the PRD describes as a
      // correction of the same product.
      product.approvalStatus = "pending";
      product.reviewedBy = null;
      product.reviewedAt = null;
      product.reviewReason = "";
    } else if (product.approvalStatus === "pending") {
      product.reviewReason = "";
    }
  }

  try {
    await product.save();
  } catch (error) {
    handleDatabaseError(error);
  }

  await cleanupRemovedImages(
    beforeImageIds,
    collectReferencedImagePublicIds(product)
  );

  return {
    product: product.toObject(),
    requiresApproval: shouldStageRevision,
  };
};

const deleteVendorProduct = async (vendorId, productId) => {
  assertObjectId(vendorId, "vendor ID");
  assertObjectId(productId, "product ID");

  const product = await Product.findOneAndUpdate(
    {
      _id: productId,
      vendorId,
      isActive: true,
    },
    {
      $set: { isActive: false },
    },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  ).lean();

  if (!product) {
    const exists = await Product.exists({
      _id: productId,
      vendorId,
    });

    if (!exists) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        "Product not found."
      );
    }

    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Product is already inactive."
    );
  }

  return product;
};

const vendorProductService = {
  getVendorProducts,
  getVendorProductById,
  createVendorProduct,
  updateVendorProduct,
  deleteVendorProduct,
};

export { generateUniqueProductSlug };
export default vendorProductService;
