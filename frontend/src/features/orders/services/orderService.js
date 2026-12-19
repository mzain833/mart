
import apiClient from "../../../lib/apiClient.js";

const getResponseData = (response) => response.data?.data;

const getMyOrders = async () => {
  const response = await apiClient.get("/orders/my-orders");

  return getResponseData(response)?.orders ?? [];
};

const getMyOrderById = async (orderId) => {
  const response = await apiClient.get(
    `/orders/my-orders/${encodeURIComponent(orderId)}`
  );

  const data = getResponseData(response);

  return {
    order: data?.order ?? null,
    returns: Array.isArray(data?.returns) ? data.returns : [],
  };
};

const getGuestOrderConfirmation = async (orderId, accessToken) => {
  if (!accessToken) {
    throw new Error("Guest order access token is required.");
  }

  const response = await apiClient.post(
    `/orders/guest/${encodeURIComponent(orderId)}/confirmation`,
    { accessToken }
  );

  return getResponseData(response)?.order ?? null;
};

const createOrder = async ({
  customer,
  items,
  deliveryMethod = "standard",
  paymentMethod = "cod",
  idempotencyKey,
}) => {
  if (
    typeof idempotencyKey !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(idempotencyKey)
  ) {
    throw new Error("A valid checkout request key is required.");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("At least one order item is required.");
  }

  const payload = {
    customer,
    items: items.map(({ product, quantity }) => ({
      sku: product.sku || product.id,
      quantity,
    })),
    deliveryMethod,
    paymentMethod,
  };

  const response = await apiClient.post("/orders", payload, {
    headers: {
      "Idempotency-Key": idempotencyKey,
    },
  });

  const result = getResponseData(response);

  if (!result?.order) {
    throw new Error("Order could not be created. Please try again.");
  }

  return result;
};

const cancelOrder = async (orderId, reason) => {
  const response = await apiClient.patch(
    `/orders/my-orders/${encodeURIComponent(orderId)}/cancel`,
    { reason }
  );

  return getResponseData(response)?.order ?? null;
};

const requestItemReturn = async (orderId, itemId, reason) => {
  const response = await apiClient.post(
    `/orders/my-orders/${encodeURIComponent(
      orderId
    )}/items/${encodeURIComponent(itemId)}/return`,
    { reason }
  );

  return getResponseData(response)?.request ?? null;
};

const cancelReturnRequest = async (returnId) => {
  const response = await apiClient.patch(
    `/orders/my-orders/returns/${encodeURIComponent(
      returnId
    )}/cancel`
  );

  return getResponseData(response)?.request ?? null;
};

const getShippingQuote = async (address, { signal } = {}) => {
  const response = await apiClient.post(
    "/shipping/quote",
    {
      city: address.city,
      province: address.province,
      area: address.area,
    },
    { signal }
  );

  return getResponseData(response)?.quote ?? null;
};

const orderService = {
  createOrder,
  getMyOrders,
  getMyOrderById,
  getGuestOrderConfirmation,
  cancelOrder,
  requestItemReturn,
  cancelReturnRequest,
  getShippingQuote,
};

export default orderService;
