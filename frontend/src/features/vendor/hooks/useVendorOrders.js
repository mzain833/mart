import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../services/vendorService";

export const ORDER_STATUS_FILTERS = Object.freeze([
  { value: "all", label: "All orders" },
  { value: "placed", label: "Placed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
]);

export const ORDER_SORT_OPTIONS = Object.freeze([
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
]);

const PAGE_SIZE = 12;

const INITIAL_FILTERS = Object.freeze({
  search: "",
  status: "all",
  sort: "newest",
  from: "",
  to: "",
  page: 1,
  limit: PAGE_SIZE,
});

const EMPTY_STATE = Object.freeze({
  key: null,
  orders: [],
  pagination: null,
  error: null,
  notEnabled: false,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Paginated vendor orders with search, item-status filter, date range and sort.
 * Loading state is derived from the request key so refetches read as loading
 * without setState inside the effect body.
 */
export default function useVendorOrders() {
  const [filters, setFiltersState] = useState(INITIAL_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);

  const requestKey = [
    filters.search,
    filters.status,
    filters.sort,
    filters.from,
    filters.to,
    filters.page,
    filters.limit,
    reloadKey,
  ].join("|");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await vendorService.getOrders(
          {
            search: filters.search || undefined,
            status: filters.status !== "all" ? filters.status : undefined,
            from: filters.from || undefined,
            to: filters.to || undefined,
            sort: filters.sort,
            page: filters.page,
            limit: filters.limit,
          },
          { signal: controller.signal }
        );

        if (!active) return;

        setState({
          key: requestKey,
          orders: result?.orders ?? [],
          pagination: result?.pagination ?? null,
          error: null,
          notEnabled: false,
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;

        setState({
          key: requestKey,
          orders: [],
          pagination: null,
          error: getApiErrorMessage(error, "We couldn't load your orders."),
          notEnabled: error?.response?.status === 404,
        });
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [filters, requestKey]);

  const updateFilters = useCallback((updates = {}) => {
    setFiltersState((previous) => ({
      ...previous,
      ...updates,
      ...(updates.page === undefined ? { page: 1 } : {}),
    }));
  }, []);

  const clearFilters = useCallback(() => {
    setFiltersState(INITIAL_FILTERS);
  }, []);

  const setPage = useCallback((page) => {
    setFiltersState((previous) => ({ ...previous, page }));
  }, []);

  const refresh = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  // Applies a server response after a status update without a full refetch.
  const replaceOrder = useCallback((order) => {
    if (!order?._id) return;

    setState((previous) => ({
      ...previous,
      orders: previous.orders.map((item) =>
        item._id === order._id ? { ...item, ...order } : item
      ),
    }));
  }, []);

  const isStale = state.key !== requestKey;

  return {
    orders: isStale ? [] : state.orders,
    pagination: isStale ? null : state.pagination,
    isLoading: isStale,
    error: isStale ? null : state.error,
    notEnabled: isStale ? false : state.notEnabled,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
    replaceOrder,
  };
}
