import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createVendorProductSchema,
  updateVendorProductSchema,
} from "../../src/validators/vendor/vendor-product.validator.js";
import { updateProductSchema } from "../../src/validators/product/product.validator.js";
import {
  hasSensitiveProductChanges,
  hasSensitiveProductInput,
} from "../../src/utils/productRevision.js";

const validProduct = {
  sku: "abc-1",
  name: "Everyday Linen Shirt",
  categoryId: "64b000000000000000000001",
  image: "https://cdn.example.com/products/shirt.jpg",
  images: [
    {
      url: "https://cdn.example.com/products/shirt.jpg",
      publicId: "nexamart/products/shirt",
    },
  ],
  price: 4500,
  description:
    "A breathable linen shirt designed for everyday wear.",
  stock: 12,
};

test("vendor product creation normalizes SKU and does not inject edit defaults", () => {
  const parsed = createVendorProductSchema.parse(validProduct);

  assert.equal(parsed.sku, "ABC-1");
  assert.equal(parsed.isNewArrival, undefined);
  assert.equal(parsed.bestSeller, undefined);
  assert.equal(parsed.isActive, undefined);
});

test("vendor product creation requires a category", () => {
  const result = createVendorProductSchema.safeParse({
    ...validProduct,
    categoryId: undefined,
    category: undefined,
  });

  assert.equal(result.success, false);
  assert.ok(
    result.error.issues.some(
      (issue) => issue.path[0] === "categoryId"
    )
  );
});

test("vendor product creation rejects admin-only fields", () => {
  for (const field of ["slug", "isActive", "approvalStatus"]) {
    const result = createVendorProductSchema.safeParse({
      ...validProduct,
      [field]: field === "slug" ? "custom-slug" : true,
    });

    assert.equal(result.success, false, field);
  }
});

test("vendor product updates stay partial and never reset flags", () => {
  assert.deepEqual(
    updateVendorProductSchema.parse({ price: 5000 }),
    { price: 5000 }
  );

  assert.deepEqual(
    updateProductSchema.parse({ price: 5000 }),
    { price: 5000 }
  );
});

test("vendor product updates reject empty payloads and empty image lists", () => {
  assert.equal(
    updateVendorProductSchema.safeParse({}).success,
    false
  );

  assert.equal(
    updateVendorProductSchema.safeParse({
      vendorId: "64b000000000000000000001",
    }).success,
    false
  );

  assert.equal(
    updateVendorProductSchema.safeParse({ images: [] }).success,
    false
  );

  assert.equal(
    updateVendorProductSchema.safeParse({ sku: "NEW-1" }).success,
    false
  );
});

test("vendor product updates validate the compare-at price", () => {
  assert.equal(
    updateVendorProductSchema.safeParse({
      price: 1000,
      compareAtPrice: 900,
    }).success,
    false
  );

  assert.equal(
    updateVendorProductSchema.safeParse({
      compareAtPrice: 900,
    }).success,
    true
  );
});

test("sensitive product content is detected against the live product", () => {
  const categoryId = "64b000000000000000000001";

  const product = {
    name: "Everyday Linen Shirt",
    description:
      "A breathable linen shirt designed for everyday wear.",
    image: "https://cdn.example.com/products/shirt.jpg",
    images: [
      {
        url: "https://cdn.example.com/products/shirt.jpg",
        publicId: "nexamart/products/shirt",
      },
    ],
    category: "Apparel",
    categoryId,
  };

  assert.equal(
    hasSensitiveProductChanges(product, { price: 5000 }),
    false
  );

  assert.equal(
    hasSensitiveProductChanges(product, {
      images: product.images,
    }),
    false
  );

  assert.equal(
    hasSensitiveProductChanges(product, {
      name: "Everyday Linen Shirt v2",
    }),
    true
  );

  assert.equal(
    hasSensitiveProductChanges(product, {
      images: [
        {
          url: "https://cdn.example.com/products/shirt-2.jpg",
          publicId: "nexamart/products/shirt-2",
        },
      ],
    }),
    true
  );

  assert.equal(
    hasSensitiveProductChanges(product, {
      categoryId: "64b000000000000000000002",
    }),
    true
  );

  assert.equal(
    hasSensitiveProductInput({ price: 5000 }),
    false
  );

  assert.equal(
    hasSensitiveProductInput({ description: "New copy" }),
    true
  );
});
