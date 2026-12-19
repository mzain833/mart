import mongoose from "mongoose";

import Product from "../../models/product/Product.model.js";
import Category from "../../models/category/Category.model.js";
import Vendor from "../../models/vendor/Vendor.Model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import features from "../../config/features.js";
import legacyVendorService from "../vendor/legacy-vendor.service.js";
import imageService from "./image.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;

const SORT_OPTIONS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: 1 },
  rating: { reviewScore: -1, reviewCount: -1, _id: -1 },
  popular: {
    reviewScore: -1,
    reviewCount: -1,
    bestSeller: -1,
    createdAt: -1,
    _id: -1,
  },
});

const throwBadRequest = (message) => {
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, message);
};

const parseInteger = (value, field, { min, max }) => {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throwBadRequest(
      `${field} must be an integer between ${min} and ${max}.`
    );
  }

  return parsed;
};

const parsePrice = (value, field) => {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    throwBadRequest(
      `${field} must be a valid non-negative number.`
    );
  }

  return parsed;
};

const parseBoolean = (value, field) => {
  if (value === "true" || value === true) return true;
  if (value === "false" || value === false) return false;

  throwBadRequest(`${field} must be true or false.`);
};

const parseMinRating = (value) => {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 5) {
    throwBadRequest(
      "Minimum rating must be a number between 0 and 5."
    );
  }

  return parsed;
};

// Public catalog reads only expose real review statistics. Products created
// before the review system (or with seeded demo ratings) report zero until
// they receive verified customer reviews.
const normalizePublicProduct = (product) => {
  if (!product) return product;

  const synced = Boolean(product.reviewStatsSyncedAt);
  const { reviewStatsSyncedAt, ...rest } = product;

  return {
    ...rest,
    rating: synced ? Number(product.rating || 0) : 0,
    reviewCount: synced ? Number(product.reviewCount || 0) : 0,
    reviewScore: synced
      ? Number(product.reviewScore || 0)
      : 0,
  };
};

const handleDatabaseError = (error) => {
  if (error?.code === 11000) {
    const duplicateField = Object.keys(error.keyPattern || {}).find(
      (field) => field !== "vendorId"
    );

    const messages = {
      sku: "A product with this SKU already exists.",
      slug: "A product with this slug already exists.",
    };

    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      messages[duplicateField] ||
        "A product with these details already exists."
    );
  }

  throw error;
};

// Resolve a category while preserving legacy string compatibility.
const resolveCategory = async ({ categoryId, category }) => {
  if (categoryId !== undefined) {
    if (!mongoose.isValidObjectId(categoryId)) {
      throwBadRequest("Invalid category ID.");
    }

    const categoryDocument = await Category.findOne({
      _id: categoryId,
      isActive: true,
    }).select("_id name");

    if (!categoryDocument) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        "Selected category was not found or is inactive."
      );
    }

    return {
      categoryId: categoryDocument._id,
      category: categoryDocument.name,
    };
  }

  if (category !== undefined) {
    const categoryDocument = await Category.findOne({
      name: category,
      isActive: true,
    }).select("_id name");

    if (categoryDocument) {
      return {
        categoryId: categoryDocument._id,
        category: categoryDocument.name,
      };
    }

    // Existing legacy products and clients remain compatible.
    return {
      category,
      categoryId: null,
    };
  }

  return {};
};

const getApprovedVendorIds = () =>
  Vendor.distinct("_id", { status: "approved" });

// Public catalog visibility is a single server-side rule shared by list,
// detail and category facets. Product approval is always enforced. The
// feature flag controls strict post-migration mode, where every visible
// product must belong to an approved vendor. Before the migration, legacy
// products without a vendor stay visible while vendor-owned products still
// require an approved vendor.
const applyPublicVisibility = async (filter) => {
  const approvedVendorIds = await getApprovedVendorIds();

  const approvalCondition = features.vendorPublicVisibility
    ? { approvalStatus: "approved" }
    : {
        $or: [
          { approvalStatus: "approved" },
          { approvalStatus: { $exists: false } },
        ],
      };

  const vendorCondition = features.vendorPublicVisibility
    ? { vendorId: { $in: approvedVendorIds } }
    : {
        $or: [
          { vendorId: null },
          { vendorId: { $exists: false } },
          { vendorId: { $in: approvedVendorIds } },
        ],
      };

  filter.$and = [
    ...(filter.$and || []),
    approvalCondition,
    vendorCondition,
  ];

  return filter;
};

const normalizeProductQuery = (query = {}) => {
  const allowedFields = new Set([
    "search",
    "category",
    "sort",
    "page",
    "limit",
    "isNewArrival",
    "bestSeller",
    "inStock",
    "minPrice",
    "maxPrice",
    "minRating",
  ]);

  for (const field of Object.keys(query)) {
    if (!allowedFields.has(field)) {
      throwBadRequest(`Unsupported query parameter: ${field}.`);
    }
  }

  if (query.search !== undefined && typeof query.search !== "string") {
    throwBadRequest("Search must be a valid string.");
  }

  if (query.category !== undefined && typeof query.category !== "string") {
    throwBadRequest("Category must be a valid string.");
  }

  const search = query.search?.trim();
  const category = query.category?.trim();

  if (search && search.length > MAX_SEARCH_LENGTH) {
    throwBadRequest("Search query is too long.");
  }

  if (query.category !== undefined && !category) {
    throwBadRequest("Category cannot be empty.");
  }

  const sort = query.sort || "newest";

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

  const minPrice =
    query.minPrice === undefined
      ? undefined
      : parsePrice(query.minPrice, "Minimum price");

  const maxPrice =
    query.maxPrice === undefined
      ? undefined
      : parsePrice(query.maxPrice, "Maximum price");

  if (
    minPrice !== undefined &&
    maxPrice !== undefined &&
    minPrice > maxPrice
  ) {
    throwBadRequest(
      "Minimum price cannot exceed maximum price."
    );
  }

  return {
    search,
    category,
    sort,
    page,
    limit,
    isNewArrival:
      query.isNewArrival === undefined
        ? undefined
        : parseBoolean(query.isNewArrival, "isNewArrival"),
    bestSeller:
      query.bestSeller === undefined
        ? undefined
        : parseBoolean(query.bestSeller, "bestSeller"),
    inStock:
      query.inStock === undefined
        ? undefined
        : parseBoolean(query.inStock, "inStock"),
    minPrice,
    maxPrice,
    minRating:
      query.minRating === undefined
        ? undefined
        : parseMinRating(query.minRating),
  };
};

const getProducts = async (query) => {
  const filters = normalizeProductQuery(query);

  const {
    search,
    category,
    sort,
    page,
    limit,
    isNewArrival,
    bestSeller,
    inStock,
    minPrice,
    maxPrice,
    minRating,
  } = filters;

  const filter = { isActive: true };

  if (search) {
    filter.$text = { $search: search };
  }

  if (category) {
    let categoryDocument = null;

    if (mongoose.isValidObjectId(category)) {
      categoryDocument = await Category.findOne({
        _id: category,
        isActive: true,
      }).select("_id name");
    } else {
      categoryDocument = await Category.findOne({
        slug: category,
        isActive: true,
      }).select("_id name");
    }

    if (categoryDocument) {
      filter.$or = [
        { categoryId: categoryDocument._id },
        {
          category: categoryDocument.name,
          categoryId: null,
        },
      ];
    } else {
      // Backward compatibility for legacy category-name filters.
      filter.category = category;
    }
  }

  if (isNewArrival !== undefined) {
    filter.isNewArrival = isNewArrival;
  }

  if (bestSeller !== undefined) {
    filter.bestSeller = bestSeller;
  }

  if (inStock === true) filter.stock = { $gt: 0 };
  if (inStock === false) filter.stock = 0;

  if (minRating !== undefined && minRating > 0) {
    filter.reviewStatsSyncedAt = { $ne: null };
    filter.rating = { $gte: minRating };
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) {
      filter.price.$gte = minPrice;
    }

    if (maxPrice !== undefined) {
      filter.price.$lte = maxPrice;
    }
  }

  await applyPublicVisibility(filter);

  const skip = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .select("-pendingRevision")
      .sort(SORT_OPTIONS[sort])
      .skip(skip)
      .limit(limit)
      .lean(),

    Product.countDocuments(filter),
  ]);

  return {
    products: products.map(normalizePublicProduct),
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

const getProductBySlug = async (slug) => {
  const filter = await applyPublicVisibility({
    slug,
    isActive: true,
  });

  const product = await Product.findOne(filter)
    .select("-pendingRevision")
    .lean();

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  return normalizePublicProduct(product);
};

const getCategories = async () => {
  const filter = await applyPublicVisibility({ isActive: true });

  return Product.distinct("category", filter);
};

const createProduct = async (values) => {
  try {
    const categoryValues = await resolveCategory(values);

    const productValues = {
      ...values,
      ...categoryValues,
    };

    // Admin-created products belong to the legacy vendor until vendor
    // self-service creation lands. The resolver is a no-op when no legacy
    // vendor is configured, so existing deployments keep working.
    if (!productValues.vendorId && features.vendorDefaultAssignment) {
      const legacyVendor = await legacyVendorService.getLegacyVendor();

      if (legacyVendor) {
        productValues.vendorId = legacyVendor._id;
        productValues.approvalStatus = "approved";
      }
    }

    return await Product.create(productValues);
  } catch (error) {
    handleDatabaseError(error);
  }
};

const updateProduct = async (productId, values) => {
  if (!mongoose.isValidObjectId(productId)) {
    throwBadRequest("Invalid product ID.");
  }

  const product = await Product.findById(productId);

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  const previousImages = (product.images || []).map((image) => ({
    url: image.url,
    publicId: image.publicId,
  }));

  const updatedPrice =
    values.price !== undefined ? values.price : product.price;

  const updatedCompareAtPrice =
    values.compareAtPrice !== undefined
      ? values.compareAtPrice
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

  const updateValues = { ...values };

  if (
    values.categoryId !== undefined ||
    values.category !== undefined
  ) {
    const categoryValues = await resolveCategory(values);
    Object.assign(updateValues, categoryValues);
  }

  if (updateValues.images?.length > 0) {
    updateValues.image = updateValues.images[0].url;
  }

  try {
    Object.assign(product, updateValues);

    await product.save();

    if (values.images !== undefined) {
      const currentPublicIds = new Set(
        (product.images || []).map((image) => image.publicId)
      );

      const removedImages = previousImages.filter(
        (image) => !currentPublicIds.has(image.publicId)
      );

      if (removedImages.length > 0) {
        await imageService.deleteProductImages(removedImages);
      }
    }

    return product;
  } catch (error) {
    handleDatabaseError(error);
  }
};

const deleteProduct = async (productId) => {
  if (!mongoose.isValidObjectId(productId)) {
    throwBadRequest("Invalid product ID.");
  }

  const product = await Product.findOneAndUpdate(
    { _id: productId, isActive: true },
    { $set: { isActive: false } },
    { new: true, runValidators: true }
  );

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  return product;
};

const productService = {
  getProducts,
  getProductBySlug,
  getCategories,
  createProduct,
  updateProduct,
  deleteProduct,
};

export {
  applyPublicVisibility,
  handleDatabaseError,
  resolveCategory,
};
export default productService;