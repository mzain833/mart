import apiClient from "../../../lib/apiClient";

const BASE_URL = "/admin/reviews";

const sanitizeParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== undefined && value !== null && value !== ""
    )
  );

const adminReviewService = {
  async getReviews(params = {}, { signal } = {}) {
    const response = await apiClient.get(BASE_URL, {
      params: sanitizeParams(params),
      signal,
    });

    return response.data.data;
  },

  async updateStatus(reviewId, { status, reason = "" }) {
    const response = await apiClient.patch(
      `${BASE_URL}/${encodeURIComponent(reviewId)}/status`,
      { status, reason }
    );

    return response.data.data.review;
  },

  async reply(reviewId, message) {
    const response = await apiClient.patch(
      `${BASE_URL}/${encodeURIComponent(reviewId)}/reply`,
      { message }
    );

    return response.data.data.review;
  },
};

export default adminReviewService;
