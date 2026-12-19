import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

import User from "../../src/models/user/User.model.js";
import Vendor from "../../src/models/vendor/Vendor.Model.js";
import Product from "../../src/models/product/Product.model.js";
import ShippingZone from "../../src/models/shipping/ShippingZone.model.js";
import Order from "../../src/models/order/Order.model.js";
import OrderItem from "../../src/models/order/OrderItem.model.js";
import ReturnRequest from "../../src/models/order/ReturnRequest.model.js";
import VendorLedger from "../../src/models/vendor/VendorLedger.model.js";
import VendorPayout from "../../src/models/vendor/VendorPayout.model.js";
import AuditEvent from "../../src/models/audit/AuditEvent.model.js";
import orderService from "../../src/services/order/order.service.js";
import refundService from "../../src/services/order/refund.service.js";
import adminOrderService from "../../src/services/admin/admin-order.service.js";
import vendorOrderService from "../../src/services/vendor/vendor-order.service.js";

const DATABASE_NAME = "nexamart_integration_test";
const integrationUri = process.env.INTEGRATION_TEST_MONGODB_URI;

const createdUserIds = [];
const createdVendorIds = [];
const createdProductIds = [];
const createdOrderIds = [];
const createdShippingZoneIds = [];
const createdReturnIds = [];

const customerPayload = {
  fullName: "Returns Integration Customer",
  email: "",
  phone: "03001234567",
  addressLine1: "12 Returns Avenue",
  addressLine2: "",
  city: "Returns City",
  province: "Returns Province",
  area: "Returns Area",
  postalCode: "54000",
};

let customer;
let otherCustomer;
let admin;
let vendorOwner;
let vendor;
let product;
let shippingZone;

const createUser = async (role, label) => {
  const user = await User.create({
    fullName: `Returns Test ${label}`,
    email: `returns-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    phone: `03${String(Date.now()).slice(-9)}`,
    password: "Integration-Test-Password-2026!",
    role,
    isActive: true,
    emailVerified: true,
  });

  createdUserIds.push(user._id);
  return user;
};

const createPaidOrder = async (label, quantity = 1) => {
  const result = await orderService.createOrder({
    customer: {
      ...customerPayload,
      email: `returns-order-${label}-${new mongoose.Types.ObjectId()}@nexamart.test`,
    },
    items: [
      {
        productId: product._id.toString(),
        sku: product.sku,
        quantity,
      },
    ],
    deliveryMethod: "standard",
    paymentMethod: "cod",
    userId: customer._id,
    idempotencyKey: `returns-${label}-${new mongoose.Types.ObjectId()}`,
  });

  createdOrderIds.push(result.order._id);

  return result.order;
};

const deliverOrderItem = async (orderId, itemId) => {
  for (const status of [
    "confirmed",
    "processing",
    "shipped",
    "delivered",
  ]) {
    await adminOrderService.updateAdminOrderItemStatus({
      orderId,
      itemId,
      status,
      reason: `Test transition to ${status}.`,
      adminId: admin._id,
    });
  }
};

const trackReturn = (request) => {
  createdReturnIds.push(request._id);
  return request;
};

const expectApiError = async (promise, statusCode, messagePattern) => {
  await assert.rejects(
    promise,
    (error) => {
      assert.equal(error.statusCode, statusCode);
      if (messagePattern) {
        assert.match(error.message, messagePattern);
      }
      return true;
    }
  );
};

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
    DATABASE_NAME,
    "Unsafe database target. Return tests require the dedicated integration database."
  );

  await mongoose.connect(integrationUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  assert.equal(mongoose.connection.db.databaseName, DATABASE_NAME);

  [customer, otherCustomer, admin, vendorOwner] =
    await Promise.all([
      createUser("customer", "customer"),
      createUser("customer", "other-customer"),
      createUser("admin", "admin"),
      createUser("customer", "vendor-owner"),
    ]);

  vendor = await Vendor.create({
    businessName: "Returns Test Store",
    slug: `returns-test-store-${new mongoose.Types.ObjectId()}`,
    ownerId: vendorOwner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString("0.10"),
  });

  createdVendorIds.push(vendor._id);

  vendorOwner.role = "vendor";
  vendorOwner.vendorId = vendor._id;
  await vendorOwner.save();

  product = await Product.create({
    sku: `RETURNS-TEST-${new mongoose.Types.ObjectId()}`,
    slug: `returns-test-${new mongoose.Types.ObjectId()}`,
    vendorId: vendor._id,
    approvalStatus: "approved",
    name: "Returns Test Product",
    category: "Integration Category",
    image: "https://cdn.example.com/products/returns-test.jpg",
    price: 100,
    description:
      "A product used by the returns and refunds integration tests.",
    stock: 20,
    isActive: true,
  });

  createdProductIds.push(product._id);

  shippingZone = await ShippingZone.create({
    name: "Returns Test Zone",
    city: customerPayload.city,
    province: customerPayload.province,
    area: customerPayload.area,
    deliveryFee: 50,
    isActive: true,
  });

  createdShippingZoneIds.push(shippingZone._id);
});

after(async () => {
  if (mongoose.connection.readyState === 0) return;

  if (createdOrderIds.length > 0) {
    const returnIds = (
      await ReturnRequest.find({
        orderId: { $in: createdOrderIds },
      })
        .select("_id")
        .lean()
    ).map((request) => request._id);

    if (returnIds.length > 0) {
      await AuditEvent.deleteMany({
        entityId: { $in: returnIds },
      });

      await ReturnRequest.deleteMany({
        _id: { $in: returnIds },
      });
    }

    await OrderItem.deleteMany({
      orderId: { $in: createdOrderIds },
    });

    await Order.deleteMany({ _id: { $in: createdOrderIds } });
  }

  if (createdVendorIds.length > 0) {
    await VendorLedger.deleteMany({
      vendorId: { $in: createdVendorIds },
    });

    await VendorPayout.deleteMany({
      vendorId: { $in: createdVendorIds },
    });
  }

  if (createdProductIds.length > 0) {
    await Product.deleteMany({ _id: { $in: createdProductIds } });
  }

  if (createdVendorIds.length > 0) {
    await Vendor.deleteMany({ _id: { $in: createdVendorIds } });
  }

  if (createdShippingZoneIds.length > 0) {
    await ShippingZone.deleteMany({
      _id: { $in: createdShippingZoneIds },
    });
  }

  if (createdUserIds.length > 0) {
    await User.deleteMany({ _id: { $in: createdUserIds } });
  }

  await mongoose.disconnect();
});

test("full return lifecycle: request, cancel, re-request, reject, approve and refund", async () => {
  const order = await createPaidOrder("lifecycle", 2);
  const orderItem = await OrderItem.findOne({
    orderId: order._id,
  });

  assert.ok(orderItem, "The order item must exist.");
  assert.equal(orderItem.quantity, 2);

  // Only delivered items can be returned.
  await expectApiError(
    refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Item has not arrived yet.",
    }),
    400,
    /delivered items/i
  );

  // Another customer cannot request a return for this order.
  await deliverOrderItem(order._id, orderItem._id);

  await expectApiError(
    refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: otherCustomer._id,
      reason: "Trying to return someone else's item.",
    }),
    404
  );

  const first = trackReturn(
    await refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Item arrived damaged in transit.",
    })
  );

  assert.equal(first.status, "pending");
  assert.equal(first.amount, 200);
  assert.equal(first.product.name, "Returns Test Product");

  // Duplicate pending request is blocked.
  await expectApiError(
    refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Submitting the same request again.",
    }),
    409,
    /already in progress/i
  );

  const cancelled = await refundService.cancelReturnRequest({
    returnId: first._id,
    userId: customer._id,
  });

  assert.equal(cancelled.status, "cancelled");

  // A closed request frees the item for a fresh request.
  const second = trackReturn(
    await refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Second attempt after cancelling.",
    })
  );

  const rejected = await refundService.rejectReturn({
    returnId: second._id,
    adminId: admin._id,
    reason: "Photos of the damage were not provided.",
  });

  assert.equal(rejected.request.status, "rejected");
  assert.equal(rejected.request.refundAmount, 0);

  const afterRejectItem = await OrderItem.findById(orderItem._id).lean();
  assert.equal(afterRejectItem.refundedAmount || 0, 0);

  const third = trackReturn(
    await refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Photos attached, requesting return again.",
    })
  );

  const stockBeforeRefund = await Product.findById(product._id)
    .select("stock")
    .lean();

  const result = await refundService.approveReturn({
    returnId: third._id,
    adminId: admin._id,
    note: "Damage confirmed by support.",
    restock: true,
  });

  assert.equal(result.request.status, "refunded");
  assert.equal(result.request.refundAmount, 200);
  assert.ok(result.request.ledgerEntryId);
  assert.equal(result.order.paymentStatus, "refunded");
  assert.equal(result.order.refundedItemsTotal, 200);

  const updatedItem = await OrderItem.findById(orderItem._id).lean();

  assert.equal(updatedItem.refundedAmount, 200);
  assert.equal(updatedItem.refunds.length, 1);
  assert.equal(updatedItem.refunds[0].amount, 200);
  assert.equal(
    String(updatedItem.refunds[0].ledgerEntryId),
    String(result.request.ledgerEntryId)
  );

  const sale = await VendorLedger.findOne({
    orderItemId: orderItem._id,
    entryType: "sale",
  }).lean();
  const reversal = await VendorLedger.findOne({
    orderItemId: orderItem._id,
    entryType: "reversal",
  }).lean();

  assert.ok(sale);
  assert.ok(reversal);
  assert.equal(reversal.gross, -200);
  assert.equal(reversal.commission, -20);
  assert.equal(reversal.net, -180);
  assert.equal(
    String(reversal._id),
    String(result.request.ledgerEntryId)
  );

  const balances = await refundService.listReturns({
    status: "refunded",
  });
  assert.ok(
    balances.returns.some(
      (entry) => String(entry._id) === String(third._id)
    )
  );

  const stockAfterRefund = await Product.findById(product._id)
    .select("stock")
    .lean();

  assert.equal(stockAfterRefund.stock, stockBeforeRefund.stock + 2);

  // Approving or refunding the same item again is rejected.
  await expectApiError(
    refundService.approveReturn({
      returnId: third._id,
      adminId: admin._id,
    }),
    409,
    /already been handled/i
  );

  await expectApiError(
    refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Trying to return an already refunded item.",
    }),
    409,
    /already been fully refunded/i
  );
});

test("direct admin refund respects pending requests and the restock choice", async () => {
  const order = await createPaidOrder("direct", 1);
  const orderItem = await OrderItem.findOne({
    orderId: order._id,
  });

  await deliverOrderItem(order._id, orderItem._id);

  const pending = trackReturn(
    await refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Customer opened a return first.",
    })
  );

  await expectApiError(
    refundService.refundOrderItemDirect({
      orderId: order._id,
      orderItemId: orderItem._id,
      adminId: admin._id,
      reason: "Admin tries to refund while a request is pending.",
      restock: false,
    }),
    409,
    /pending/i
  );

  await refundService.rejectReturn({
    returnId: pending._id,
    adminId: admin._id,
    reason: "Customer request withdrawn by support.",
  });

  const stockBefore = await Product.findById(product._id)
    .select("stock")
    .lean();

  const result = await refundService.refundOrderItemDirect({
    orderId: order._id,
    orderItemId: orderItem._id,
    adminId: admin._id,
    reason: "Goodwill refund for delayed delivery.",
    restock: false,
  });

  assert.equal(result.request.status, "refunded");
  assert.equal(result.request.source, "admin");
  assert.equal(result.request.refundAmount, 100);
  assert.equal(result.order.paymentStatus, "refunded");

  const stockAfter = await Product.findById(product._id)
    .select("stock")
    .lean();

  assert.equal(stockAfter.stock, stockBefore.stock);
});

test("expired return window blocks customer requests but not admin refunds", async () => {
  const order = await createPaidOrder("expired", 1);
  const orderItem = await OrderItem.findOne({
    orderId: order._id,
  });

  await deliverOrderItem(order._id, orderItem._id);

  const oldDate = new Date(
    Date.now() - 60 * 24 * 60 * 60 * 1000
  );

  await OrderItem.updateOne(
    { _id: orderItem._id },
    { $set: { deliveredAt: oldDate } }
  );

  await expectApiError(
    refundService.createReturnRequest({
      orderId: order._id,
      orderItemId: orderItem._id,
      userId: customer._id,
      reason: "Late request after the return window.",
    }),
    400,
    /window .* closed/i
  );

  const result = await refundService.refundOrderItemDirect({
    orderId: order._id,
    orderItemId: orderItem._id,
    adminId: admin._id,
    reason: "Admin approved a late goodwill refund.",
    restock: true,
  });

  assert.equal(result.request.status, "refunded");
  assert.equal(result.request.refundAmount, 100);

  // Admin and vendor order views expose the return records.
  const adminDetails = await adminOrderService.getAdminOrderById(
    order._id
  );
  assert.equal(adminDetails.returns.length, 1);
  assert.equal(
    adminDetails.returns[0].refundAmount,
    100
  );

  const vendorDetails = await vendorOrderService.getVendorOrderById(
    vendor._id,
    order._id
  );
  assert.equal(vendorDetails.returns.length, 1);

  const auditEvents = await AuditEvent.find({
    entityType: "ReturnRequest",
    entityId: result.request._id,
    action: "return.refunded",
  }).lean();
  assert.equal(auditEvents.length, 1);
});

test("vendor order details only show returns for the vendor's own items", async () => {
  const otherVendorOwner = await createUser(
    "customer",
    "other-vendor-owner"
  );
  const otherVendor = await Vendor.create({
    businessName: "Other Returns Vendor",
    slug: `other-returns-vendor-${new mongoose.Types.ObjectId()}`,
    ownerId: otherVendorOwner._id,
    status: "approved",
    commissionRate: mongoose.Types.Decimal128.fromString("0.15"),
  });

  createdVendorIds.push(otherVendor._id);

  const otherProduct = await Product.create({
    sku: `RETURNS-OTHER-${new mongoose.Types.ObjectId()}`,
    slug: `returns-other-${new mongoose.Types.ObjectId()}`,
    vendorId: otherVendor._id,
    approvalStatus: "approved",
    name: "Other Vendor Product",
    category: "Integration Category",
    image: "https://cdn.example.com/products/other-vendor.jpg",
    price: 80,
    description:
      "A second vendor product used to test scoped return visibility.",
    stock: 10,
    isActive: true,
  });

  createdProductIds.push(otherProduct._id);

  const created = await orderService.createOrder({
    customer: {
      ...customerPayload,
      email: `returns-order-mixed-${new mongoose.Types.ObjectId()}@nexamart.test`,
    },
    items: [
      { sku: product.sku, quantity: 1 },
      { sku: otherProduct.sku, quantity: 1 },
    ],
    deliveryMethod: "standard",
    paymentMethod: "cod",
    userId: customer._id,
    idempotencyKey: `returns-mixed-${new mongoose.Types.ObjectId()}`,
  });

  const orderId = created.order._id;
  createdOrderIds.push(orderId);

  const vendorItems = await OrderItem.find({
    orderId,
    vendorId: { $in: [vendor._id, otherVendor._id] },
  }).lean();

  assert.equal(vendorItems.length, 2);

  for (const orderItem of vendorItems) {
    await deliverOrderItem(orderId, orderItem._id);
  }

  const owningItem = vendorItems.find(
    (item) => String(item.vendorId) === String(vendor._id)
  );
  const otherItem = vendorItems.find(
    (item) => String(item.vendorId) === String(otherVendor._id)
  );

  trackReturn(
    await refundService.createReturnRequest({
      orderId,
      orderItemId: owningItem._id,
      userId: customer._id,
      reason: "Scoped visibility check for another vendor.",
    })
  );

  const otherVendorView =
    await vendorOrderService.getVendorOrderById(
      otherVendor._id,
      orderId
    );

  assert.equal(otherVendorView.returns.length, 0);
  assert.equal(otherVendorView.order.items.length, 1);
  assert.equal(
    String(otherVendorView.order.items[0]._id),
    String(otherItem._id)
  );

  const owningVendorView =
    await vendorOrderService.getVendorOrderById(
      vendor._id,
      orderId
    );

  assert.equal(owningVendorView.returns.length, 1);
  assert.equal(owningVendorView.order.items.length, 1);
  assert.equal(
    String(owningVendorView.returns[0].vendorId),
    String(vendor._id)
  );
});
