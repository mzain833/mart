import vendorProductService from "../../services/vendor/vendor-product.service.js";
import imageService from "../../services/product/image.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const getVendorProducts = async (req, res, next) => {
  try {
    const result = await vendorProductService.getVendorProducts(
      req.vendor._id,
      req.query
    );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        result,
        "Vendor products retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const getVendorProductById = async (req, res, next) => {
  try {
    const product =
      await vendorProductService.getVendorProductById(
        req.vendor._id,
        req.params.id
      );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { product },
        "Vendor product retrieved successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const createVendorProduct = async (req, res, next) => {
  try {
    const product =
      await vendorProductService.createVendorProduct({
        vendorId: req.vendor._id,
        values: req.body,
      });

    return res.status(HTTP_STATUS.CREATED).json(
      new ApiResponse(
        HTTP_STATUS.CREATED,
        { product },
        "Product submitted for approval."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const updateVendorProduct = async (req, res, next) => {
  try {
    const result =
      await vendorProductService.updateVendorProduct({
        vendorId: req.vendor._id,
        userId: req.user._id,
        productId: req.params.id,
        values: req.body,
      });

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        {
          product: result.product,
          requiresApproval: result.requiresApproval,
        },
        result.requiresApproval
          ? "Product changes submitted for approval."
          : "Product updated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const deleteVendorProduct = async (req, res, next) => {
  try {
    const product =
      await vendorProductService.deleteVendorProduct(
        req.vendor._id,
        req.params.id
      );

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { product },
        "Product deactivated successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const uploadVendorProductImages = async (req, res, next) => {
  try {
    if (!req.files?.length) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Please select at least one image."
      );
    }

    const images = await imageService.uploadProductImages(
      req.files
    );

    return res.status(HTTP_STATUS.CREATED).json(
      new ApiResponse(
        HTTP_STATUS.CREATED,
        { images },
        "Product images uploaded successfully."
      )
    );
  } catch (error) {
    return next(error);
  }
};

const vendorProductController = {
  getVendorProducts,
  getVendorProductById,
  createVendorProduct,
  updateVendorProduct,
  deleteVendorProduct,
  uploadVendorProductImages,
};

export default vendorProductController;
