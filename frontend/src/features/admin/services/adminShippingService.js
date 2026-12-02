
import apiClient from "../../../lib/apiClient";

const BASE_URL = "/admin/shipping-zones";

const adminShippingService = {
  async getZones(params = {}, { signal } = {}) {
    const response = await apiClient.get(BASE_URL, {
      params,
      signal,
    });

    return response.data.data;
  },

  async createZone(payload) {
    const response = await apiClient.post(BASE_URL, payload);

    return response.data.data.zone;
  },

  async updateZone(zoneId, payload) {
    const response = await apiClient.patch(
      `${BASE_URL}/${zoneId}`,
      payload
    );

    return response.data.data.zone;
  },

  async activateZone(zoneId) {
    const response = await apiClient.patch(
      `${BASE_URL}/${zoneId}/activate`
    );

    return response.data.data.zone;
  },

  async deactivateZone(zoneId) {
    const response = await apiClient.patch(
      `${BASE_URL}/${zoneId}/deactivate`
    );

    return response.data.data.zone;
  },
};

export default adminShippingService;
