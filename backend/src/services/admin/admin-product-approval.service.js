import mongoose from "mongoose";

import Product from "../../models/product/Product.model.js";
import Vendor from "../../models/vendor/Vendor.Model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { collectReferencedImagePublicIds } from "../../utils/productRevision.js";
import imageService from "../product/image.service.js";

const assertObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid ${label}.`
    );
  }
};

const assertVendorIsApprovable = async (vendorId) => {
  if (!vendorId) {
    return;
  }

  const vendor = await Vendor.findById(vendorId)
    .select("_id status")
    .lean();

  if (!vendor || vendor.status !== "approved") {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "The product's vendor is not approved, so the product cannot be approved."
    );
  }
};

const buildRevisionContent = (revision) => ({
  name: revision.name,
  slug: revision.slug,
  category: revision.category,
  categoryId: revision.categoryId ?? null,
  image: revision.image,
  images: revision.images ?? [],
  description: revision.description,
});

const throwApprovalConflict = () => {
  throw new ApiError(
    HTTP_STATUS.CONFLICT,
    "Product approval was changed by another request. Refresh and try again."
  );
};

const handleDuplicateKey = (error) => {
  if (error?.code === 11000) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "The revised product slug is already in use. The vendor must update and resubmit the product."
    );
  }

  throw error;
};

const approveRevision = async ({
  product,
  revision,
  reviewedBy,
  reviewedAt,
  reason,
}) => {
  const beforeImageIds =
    collectReferencedImagePublicIds(product);

  let updatedProduct;

  try {
    updatedProduct = await Product.findOneAndUpdate(
      {
        _id: product._id,
        "pendingRevision.status": "pending",
        "pendingRevision.revisionNumber":
          revision.revisionNumber,
      },
      {
        $set: {
          ...buildRevisionContent(revision),
          approvalStatus: "approved",
          pendingRevision: null,
          reviewedBy,
          reviewedAt,
          reviewReason:
            reason || "Product revision approved.",
        },
      },
      {
        returnDocument: "after",
        runValidators: true,
        context: "query",
      }
    ).lean();
  } catch (error) {
    handleDuplicateKey(error);
  }

  if (!updatedProduct) {
    throwApprovalConflict();
  }

  await imageService.deleteRemovedImages(
    beforeImageIds,
    collectReferencedImagePublicIds(updatedProduct)
  );

  return updatedProduct;
};

const rejectRevision = async ({
  product,
  revision,
  reviewedBy,
  reviewedAt,
  reason,
}) => {
  const updatedProduct = await Product.findOneAndUpdate(
    {
      _id: product._id,
      "pendingRevision.status": "pending",
      "pendingRevision.revisionNumber":
        revision.revisionNumber,
    },
    {
      $set: {
        "pendingRevision.status": "rejected",
        "pendingRevision.reviewedBy": reviewedBy,
        "pendingRevision.reviewedAt": reviewedAt,
        "pendingRevision.reviewReason": reason,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  ).lean();

  if (!updatedProduct) {
    throwApprovalConflict();
  }

  return updatedProduct;
};

const updateProductApproval = async ({
  productId,
  status,
  reason,
  reviewedBy,
}) => {
  assertObjectId(productId, "product ID");
  assertObjectId(reviewedBy, "administrator ID");

  const normalizedReason = String(reason || "").trim();

  if (
    status === "rejected" &&
    normalizedReason.length < 5
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "A rejection reason of at least 5 characters is required."
    );
  }

  const product = await Product.findById(productId).lean();

  if (!product) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "Product not found."
    );
  }

  if (status === "approved") {
    await assertVendorIsApprovable(product.vendorId);
  }

  const reviewedAt = new Date();
  const pendingRevision =
    product.pendingRevision?.status === "pending"
      ? product.pendingRevision
      : null;

  if (pendingRevision) {
    return status === "approved"
      ? approveRevision({
          product,
          revision: pendingRevision,
          reviewedBy,
          reviewedAt,
          reason: normalizedReason,
        })
      : rejectRevision({
          product,
          revision: pendingRevision,
          reviewedBy,
          reviewedAt,
          reason: normalizedReason,
        });
  }

  if (product.approvalStatus === "approved") {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Product is already approved."
    );
  }

  if (product.approvalStatus === "rejected") {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      status === "approved"
        ? "Rejected products must be resubmitted by the vendor before they can be approved."
        : "Product is already rejected."
    );
  }

  const beforeImageIds =
    collectReferencedImagePublicIds(product);

  const updatedProduct = await Product.findOneAndUpdate(
    {
      _id: productId,
      approvalStatus: "pending",
    },
    {
      $set: {
        approvalStatus: status,
        pendingRevision: null,
        reviewedBy,
        reviewedAt,
        reviewReason:
          status === "approved"
            ? normalizedReason || "Product approved."
            : normalizedReason,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
      context: "query",
    }
  ).lean();

  if (!updatedProduct) {
    throwApprovalConflict();
  }

  await imageService.deleteRemovedImages(
    beforeImageIds,
    collectReferencedImagePublicIds(updatedProduct)
  );

  return updatedProduct;
};

const adminProductApprovalService = {
  updateProductApproval,
};

export default adminProductApprovalService;
