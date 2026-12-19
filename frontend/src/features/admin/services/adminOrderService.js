
import apiClient from "../../../lib/apiClient";

const BASE_URL = "/admin/orders";

const sanitizeParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== ""
    )
  );

const adminOrderService = {
  async getOrders(params = {}, { signal } = {}) {
    const response = await apiClient.get(BASE_URL, {
      params: sanitizeParams(params),
      signal,
    });

    return response.data.data;
  },

  async getOrderById(orderId, { signal } = {}) {
    const response = await apiClient.get(
      `${BASE_URL}/${encodeURIComponent(orderId)}`,
      { signal }
    );

    return response.data.data;
  },

  async updateOrderStatus(orderId, payload) {
    const response = await apiClient.patch(
      `${BASE_URL}/${encodeURIComponent(orderId)}/status`,
      payload
    );

    return response.data.data.order;
  },

  async cancelOrder(orderId, reason) {
    const response = await apiClient.patch(
      `${BASE_URL}/${encodeURIComponent(orderId)}/cancel`,
      { reason }
    );

    return response.data.data.order;
  },

  async refundOrderItem(orderId, itemId, { reason, restock = true }) {
    const response = await apiClient.post(
      `${BASE_URL}/${encodeURIComponent(
        orderId
      )}/items/${encodeURIComponent(itemId)}/refund`,
      { reason, restock }
    );

    return response.data.data;
  },

  async getReturns(params = {}, { signal } = {}) {
    const response = await apiClient.get("/admin/returns", {
      params: sanitizeParams(params),
      signal,
    });

    return response.data.data;
  },

  async approveReturn(returnId, { note = "", restock = true } = {}) {
    const response = await apiClient.patch(
      `/admin/returns/${encodeURIComponent(returnId)}/approve`,
      { note, restock }
    );

    return response.data.data;
  },

  async rejectReturn(returnId, reason) {
    const response = await apiClient.patch(
      `/admin/returns/${encodeURIComponent(returnId)}/reject`,
      { reason }
    );

    return response.data.data;
  },
};

export default adminOrderService;
