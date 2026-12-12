import "dotenv/config";

import assert from "node:assert/strict";
import {
  after,
  afterEach,
  before,
  test,
} from "node:test";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import Product from "../../src/models/product/Product.model.js";
import vendorProductService from "../../src/services/vendor/vendor-product.service.js";
import adminProductApprovalService from "../../src/services/admin/admin-product-approval.service.js";

const EXPECTED_DATABASE = "nexamart_integration_test";

const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdUserIds = [];
const createdVendorIds = [];
const createdProductIds = [];

const adminId = new mongoose.Types.ObjectId();

const createOwner = async (label = "Vendor Product Owner") => {
  const owner = await User.create({
    fullName: label,
    email: `vendor-product-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: "03001234567",
    password: "Integration-Test-Password-2026!",
    role: "customer",
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(owner._id);

  return owner;
};

const createVendor = async () => {
  const owner = await createOwner();

  const vendor = await Vendor.create({
    businessName: "Vendor Product Integration Store",
    slug: `vendor-product-store-${new mongoose.Types.ObjectId()}`,
    ownerId: owner._id,
    status: "approved",
  });

  createdVendorIds.push(vendor._id);

  return vendor;
};

const productPayload = (overrides = {}) => ({
  sku: `SKU-${new mongoose.Types.ObjectId()}`,
  name: `Integration Product ${new mongoose.Types.ObjectId()}`,
  category: "Integration Category",
  image: "https://cdn.example.com/products/integration.jpg",
  images: [
    {
      url: "https://cdn.example.com/products/integration.jpg",
      publicId: "nexamart/products/integration",
    },
  ],
  price: 4500,
  description:
    "An integration product used to verify the vendor approval workflow.",
  stock: 10,
  ...overrides,
});

const createProduct = async (vendorId, overrides = {}) => {
  const product = await vendorProductService.createVendorProduct({
    vendorId,
    values: productPayload(overrides),
  });

  createdProductIds.push(product._id);

  return product;
};

const approveProduct = (productId, reason = "Product content verified.") =>
  adminProductApprovalService.updateProductApproval({
    productId,
    status: "approved",
    reason,
    reviewedBy: adminId,
  });

const rejectProduct = (productId, reason) =>
  adminProductApprovalService.updateProductApproval({
    productId,
    status: "rejected",
    reason,
    reviewedBy: adminId,
  });

before(async () => {
  assert.ok(
    integrationUri,
    "INTEGRATION_TEST_MONGODB_URI is required."
  );

  const parsedUri = new URL(integrationUri);
  const databaseName = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, "")
  );

  assert.equal(
    databaseName,
    EXPECTED_DATABASE,
    "Unsafe database target. Vendor product tests must use the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(
    mongoose.connection.db.databaseName,
    EXPECTED_DATABASE,
    "Connected to an unexpected database."
  );
});

afterEach(async () => {
  if (createdProductIds.length > 0) {
    await Product.deleteMany({
      _id: { $in: createdProductIds },
    });

    createdProductIds.length = 0;
  }

  if (createdVendorIds.length > 0) {
    await Vendor.deleteMany({
      _id: { $in: createdVendorIds },
    });

    createdVendorIds.length = 0;
  }

  if (createdUserIds.length > 0) {
    await User.deleteMany({
      _id: { $in: createdUserIds },
    });

    createdUserIds.length = 0;
  }
});

after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test("vendor products start pending and can be approved", async () => {
  const vendor = await createVendor();
  const product = await createProduct(vendor._id, {
    name: "Pending Vendor Product",
  });

  assert.equal(product.approvalStatus, "pending");
  assert.equal(product.isActive, true);
  assert.equal(product.vendorId.toString(), vendor._id.toString());
  assert.ok(
    product.slug.startsWith("pending-vendor-product")
  );

  const approved = await approveProduct(product._id);

  assert.equal(approved.approvalStatus, "approved");
  assert.equal(approved.reviewedBy.toString(), adminId.toString());
  assert.equal(approved.reviewReason, "Product content verified.");
  assert.ok(approved.reviewedAt instanceof Date);

  const persisted = await Product.findById(product._id).lean();

  assert.equal(persisted.approvalStatus, "approved");
});

test("price changes apply immediately while content changes require review", async () => {
  const vendor = await createVendor();
  const product = await createProduct(vendor._id, {
    name: "Revision Workflow Product",
  });

  await approveProduct(product._id);

  const priceUpdate = await vendorProductService.updateVendorProduct({
    vendorId: vendor._id,
    userId: vendor.ownerId,
    productId: product._id,
    values: { price: 5200, stock: 8 },
  });

  assert.equal(priceUpdate.requiresApproval, false);
  assert.equal(priceUpdate.product.price, 5200);
  assert.equal(priceUpdate.product.stock, 8);
  assert.equal(priceUpdate.product.pendingRevision, null);

  const contentUpdate =
    await vendorProductService.updateVendorProduct({
      vendorId: vendor._id,
      userId: vendor.ownerId,
      productId: product._id,
      values: {
        name: "Revision Workflow Product v2",
        description:
          "Updated product copy that must be reviewed by an administrator.",
      },
    });

  assert.equal(contentUpdate.requiresApproval, true);
  assert.equal(
    contentUpdate.product.name,
    "Revision Workflow Product"
  );
  assert.equal(
    contentUpdate.product.pendingRevision.status,
    "pending"
  );
  assert.equal(
    contentUpdate.product.pendingRevision.name,
    "Revision Workflow Product v2"
  );
  assert.equal(
    contentUpdate.product.approvalStatus,
    "approved"
  );

  const approvedRevision = await approveProduct(product._id);

  assert.equal(
    approvedRevision.name,
    "Revision Workflow Product v2"
  );
  assert.ok(
    approvedRevision.slug.startsWith(
      "revision-workflow-product-v2"
    )
  );
  assert.equal(approvedRevision.pendingRevision, null);
  assert.equal(approvedRevision.approvalStatus, "approved");
});

test("a rejected revision can be corrected and resubmitted", async () => {
  const vendor = await createVendor();
  const product = await createProduct(vendor._id, {
    name: "Rejected Revision Product",
  });

  await approveProduct(product._id);

  await vendorProductService.updateVendorProduct({
    vendorId: vendor._id,
    userId: vendor.ownerId,
    productId: product._id,
    values: {
      description:
        "First revision content that the administrator will reject.",
    },
  });

  const rejected = await rejectProduct(
    product._id,
    "Description does not match the product images."
  );

  assert.equal(rejected.approvalStatus, "approved");
  assert.equal(rejected.description.startsWith("First revision"), false);
  assert.equal(rejected.pendingRevision.status, "rejected");
  assert.equal(
    rejected.pendingRevision.reviewReason,
    "Description does not match the product images."
  );

  const resubmitted =
    await vendorProductService.updateVendorProduct({
      vendorId: vendor._id,
      userId: vendor.ownerId,
      productId: product._id,
      values: {
        description:
          "Corrected revision content that now matches the images.",
      },
    });

  assert.equal(resubmitted.requiresApproval, true);
  assert.equal(
    resubmitted.product.pendingRevision.status,
    "pending"
  );
  assert.equal(
    resubmitted.product.pendingRevision.revisionNumber,
    2
  );

  const approvedRevision = await approveProduct(product._id);

  assert.equal(
    approvedRevision.description,
    "Corrected revision content that now matches the images."
  );
  assert.equal(approvedRevision.pendingRevision, null);
});

test("a rejected revision is not carried into the next submission", async () => {
  const vendor = await createVendor();
  const product = await createProduct(vendor._id, {
    name: "Rejected Base Product",
    description:
      "Approved live description that must stay published after a rejection.",
  });

  await approveProduct(product._id);

  await vendorProductService.updateVendorProduct({
    vendorId: vendor._id,
    userId: vendor.ownerId,
    productId: product._id,
    values: {
      description:
        "Rejected revision description that must never reach the live product.",
    },
  });

  await rejectProduct(
    product._id,
    "The revised description does not match the product."
  );

  const resubmitted =
    await vendorProductService.updateVendorProduct({
      vendorId: vendor._id,
      userId: vendor.ownerId,
      productId: product._id,
      values: {
        name: "Rejected Base Product v2",
      },
    });

  assert.equal(resubmitted.requiresApproval, true);
  assert.equal(
    resubmitted.product.pendingRevision.description,
    "Approved live description that must stay published after a rejection.",
    "A rejected revision must not seed the next pending revision."
  );
  assert.equal(
    resubmitted.product.pendingRevision.name,
    "Rejected Base Product v2"
  );

  const approvedRevision = await approveProduct(product._id);

  assert.equal(
    approvedRevision.description,
    "Approved live description that must stay published after a rejection."
  );
  assert.equal(approvedRevision.name, "Rejected Base Product v2");
});

test("a rejected new product returns to pending after correction", async () => {
  const vendor = await createVendor();
  const product = await createProduct(vendor._id, {
    name: "Correction Product",
  });

  const rejected = await rejectProduct(
    product._id,
    "Product images are too low resolution."
  );

  assert.equal(rejected.approvalStatus, "rejected");
  assert.equal(
    rejected.reviewReason,
    "Product images are too low resolution."
  );

  const corrected =
    await vendorProductService.updateVendorProduct({
      vendorId: vendor._id,
      userId: vendor.ownerId,
      productId: product._id,
      values: {
        name: "Corrected Product",
        stock: 25,
      },
    });

  assert.equal(corrected.requiresApproval, false);
  assert.equal(corrected.product.approvalStatus, "pending");
  assert.equal(corrected.product.reviewReason, "");
  assert.equal(corrected.product.name, "Corrected Product");
  assert.ok(corrected.product.slug.startsWith("corrected-product"));
});

test("vendors cannot read, update or delete another vendor's product", async () => {
  const firstVendor = await createVendor();
  const secondVendor = await createVendor();

  const product = await createProduct(firstVendor._id, {
    name: "Isolated Product",
  });

  await assert.rejects(
    () =>
      vendorProductService.getVendorProductById(
        secondVendor._id,
        product._id
      ),
    (error) => error.statusCode === 404
  );

  await assert.rejects(
    () =>
      vendorProductService.updateVendorProduct({
        vendorId: secondVendor._id,
        userId: secondVendor.ownerId,
        productId: product._id,
        values: { price: 100 },
      }),
    (error) => error.statusCode === 404
  );

  await assert.rejects(
    () =>
      vendorProductService.deleteVendorProduct(
        secondVendor._id,
        product._id
      ),
    (error) => error.statusCode === 404
  );
});

test("vendor product listing filters by approval status", async () => {
  const vendor = await createVendor();

  const pendingProduct = await createProduct(vendor._id, {
    name: "Pending Listing Product",
  });

  const approvedProduct = await createProduct(vendor._id, {
    name: "Approved Listing Product",
  });

  await approveProduct(approvedProduct._id);

  const pendingList = await vendorProductService.getVendorProducts(
    vendor._id,
    { status: "pending" }
  );

  assert.equal(pendingList.pagination.total, 1);
  assert.equal(
    pendingList.products[0]._id.toString(),
    pendingProduct._id.toString()
  );

  const searchList = await vendorProductService.getVendorProducts(
    vendor._id,
    { search: "Approved Listing" }
  );

  assert.equal(searchList.pagination.total, 1);
  assert.equal(
    searchList.products[0]._id.toString(),
    approvedProduct._id.toString()
  );
});

test("vendor updates keep compare-at price above the selling price", async () => {
  const vendor = await createVendor();

  const product = await createProduct(vendor._id, {
    name: "Pricing Validation Product",
    price: 4500,
  });

  await assert.rejects(
    () =>
      vendorProductService.updateVendorProduct({
        vendorId: vendor._id,
        userId: vendor.ownerId,
        productId: product._id,
        values: { compareAtPrice: 4000 },
      }),
    (error) => error.statusCode === 400
  );

  await assert.rejects(
    () =>
      vendorProductService.updateVendorProduct({
        vendorId: vendor._id,
        userId: vendor.ownerId,
        productId: product._id,
        values: { price: 5000, compareAtPrice: 4800 },
      }),
    (error) => error.statusCode === 400
  );

  const validUpdate =
    await vendorProductService.updateVendorProduct({
      vendorId: vendor._id,
      userId: vendor.ownerId,
      productId: product._id,
      values: { compareAtPrice: 5200 },
    });

  assert.equal(validUpdate.product.compareAtPrice, 5200);
  assert.equal(validUpdate.product.price, 4500);
});

