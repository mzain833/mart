import apiClient from "../../../lib/apiClient";

const VENDOR_BASE = "/vendor";
const VENDOR_APPLICATION_BASE = "/vendors";
const ADMIN_VENDOR_BASE = "/admin/vendors";
const ADMIN_PAYOUTS_BASE = "/admin/payouts";

const sanitizeParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== undefined && value !== null && value !== ""
    )
  );

const vendorService = {
  // Applicant (any signed-in customer). A rejected application can be resubmitted.
  async applyForVendor({ businessName }) {
    const response = await apiClient.post(VENDOR_APPLICATION_BASE, {
      businessName,
    });
    return response.data.data.vendor;
  },

  // Profile (vendor self-service)
  async getProfile({ signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/profile`, {
      signal,
    });
    return response.data.data.vendor;
  },

  async updateProfile(values) {
    const response = await apiClient.patch(
      `${VENDOR_BASE}/profile`,
      values
    );
    return response.data.data.vendor;
  },

  // Products (vendor self-service)
  async getProducts(params = {}, { signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/products`, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data;
  },

  async getProductById(productId, { signal } = {}) {
    const response = await apiClient.get(
      `${VENDOR_BASE}/products/${encodeURIComponent(productId)}`,
      { signal }
    );
    return response.data.data.product;
  },

  async createProduct(payload) {
    const response = await apiClient.post(`${VENDOR_BASE}/products`, payload);
    return response.data.data.product;
  },

  async updateProduct(productId, payload) {
    const response = await apiClient.patch(
      `${VENDOR_BASE}/products/${encodeURIComponent(productId)}`,
      payload
    );
    return response.data.data.product;
  },

  async deleteProduct(productId) {
    const response = await apiClient.delete(
      `${VENDOR_BASE}/products/${encodeURIComponent(productId)}`
    );
    return response.data.data.product;
  },

  async getCategories({ signal } = {}) {
    const response = await apiClient.get("/categories", { signal });
    return response.data.data.categories;
  },

  async uploadProductImages(files) {
    if (!Array.isArray(files) || files.length === 0) {
      throw new Error("Choose at least one image to upload.");
    }

    const formData = new FormData();
    files.forEach((file) => {
      formData.append("images", file);
    });

    const response = await apiClient.post(
      `${VENDOR_BASE}/products/images`,
      formData
    );
    return response.data.data.images;
  },

  // Orders (vendor self-service)
  async getOrders(params = {}, { signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/orders`, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data;
  },

  async getOrderById(orderId, { signal } = {}) {
    const response = await apiClient.get(
      `${VENDOR_BASE}/orders/${encodeURIComponent(orderId)}`,
      { signal }
    );
    return response.data.data;
  },

  async updateOrderItemStatus(orderId, itemId, payload) {
    const response = await apiClient.patch(
      `${VENDOR_BASE}/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}/status`,
      payload
    );
    return response.data.data;
  },

  // Stats (vendor self-service)
  async getStats(params = {}, { signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/stats`, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data.stats;
  },

  // Ledger (vendor self-service)
  async getLedger(params = {}, { signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/ledger`, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data;
  },

  // Payouts (vendor self-service)
  async getPayouts(params = {}, { signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/payouts`, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data;
  },

  // Payout account (vendor self-service)
  async getPayoutAccount({ signal } = {}) {
    const response = await apiClient.get(`${VENDOR_BASE}/payout-account`, {
      signal,
    });
    return response.data.data.payoutAccount;
  },

  async savePayoutAccount(payload) {
    const response = await apiClient.put(
      `${VENDOR_BASE}/payout-account`,
      payload
    );
    return response.data.data.payoutAccount;
  },

  // Admin vendor payout account
  async getAdminVendorPayoutAccount(vendorId, { signal } = {}) {
    const response = await apiClient.get(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/payout-account`,
      { signal }
    );
    return response.data.data.payoutAccount;
  },

  async verifyAdminVendorPayoutAccount(vendorId, payload) {
    const response = await apiClient.patch(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/payout-account/verification`,
      payload
    );
    return response.data.data.payoutAccount;
  },

  async revealAdminVendorPayoutAccount(vendorId, payload = {}) {
    const response = await apiClient.post(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/payout-account/reveal`,
      payload
    );
    return response.data.data.payoutAccount;
  },

  // Admin vendor management (admin / super_admin)
  async getAdminVendors(params = {}, { signal } = {}) {
    const response = await apiClient.get(ADMIN_VENDOR_BASE, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data;
  },

  async getAdminVendorById(vendorId, { signal } = {}) {
    const response = await apiClient.get(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}`,
      { signal }
    );
    return response.data.data;
  },

  async getAdminVendorLedger(vendorId, params = {}, { signal } = {}) {
    const response = await apiClient.get(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/ledger`,
      {
        params: sanitizeParams(params),
        signal,
      }
    );
    return response.data.data;
  },

  // Admin payouts (admin)
  async getAdminPayouts(params = {}, { signal } = {}) {
    const response = await apiClient.get(ADMIN_PAYOUTS_BASE, {
      params: sanitizeParams(params),
      signal,
    });
    return response.data.data;
  },

  // Record payout (super_admin) — caller must send Idempotency-Key header
  async recordAdminVendorPayout(vendorId, payload, headers = {}) {
    const response = await apiClient.post(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/payouts`,
      payload,
      { headers }
    );
    return response.data.data;
  },

  // Change vendor status (super_admin)
  async updateAdminVendorStatus(vendorId, payload) {
    const response = await apiClient.patch(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/status`,
      payload
    );
    return response.data.data;
  },

  // Change vendor commission (super_admin); commissionRate is a fraction 0..1
  async updateAdminVendorCommission(vendorId, payload) {
    const response = await apiClient.patch(
      `${ADMIN_VENDOR_BASE}/${encodeURIComponent(vendorId)}/commission`,
      payload
    );
    return response.data.data;
  },
};

export default vendorService;
