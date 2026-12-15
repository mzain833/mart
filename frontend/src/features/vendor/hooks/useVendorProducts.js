import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../services/vendorService";

export const PRODUCT_STATUS_OPTIONS = Object.freeze([
  { value: "all", label: "All approval states" },
  { value: "pending", label: "Awaiting review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
]);

export const PRODUCT_SORT_OPTIONS = Object.freeze([
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "price_asc", label: "Price low to high" },
  { value: "price_desc", label: "Price high to low" },
  { value: "stock_asc", label: "Stock low to high" },
  { value: "stock_desc", label: "Stock high to low" },
]);

const PAGE_SIZE = 12;

const INITIAL_FILTERS = Object.freeze({
  search: "",
  status: "all",
  sort: "newest",
  category: "",
  page: 1,
  limit: PAGE_SIZE,
});

const EMPTY_STATE = Object.freeze({
  key: null,
  products: [],
  pagination: null,
  error: null,
  notEnabled: false,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Paginated vendor catalogue with search, approval status, category and sort.
 * The request key keeps loading state derived instead of set inside effects.
 */
export default function useVendorProducts() {
  const [filters, setFiltersState] = useState(INITIAL_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);
  const [categories, setCategories] = useState([]);

  const requestKey = [
    filters.search,
    filters.status,
    filters.sort,
    filters.category,
    filters.page,
    filters.limit,
    reloadKey,
  ].join("|");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await vendorService.getProducts(
          {
            search: filters.search,
            status: filters.status,
            category: filters.category,
            sort: filters.sort,
            page: filters.page,
            limit: filters.limit,
          },
          { signal: controller.signal }
        );

        if (!active) return;

        setState({
          key: requestKey,
          products: result?.products ?? [],
          pagination: result?.pagination ?? null,
          error: null,
          notEnabled: false,
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;

        setState({
          key: requestKey,
          products: [],
          pagination: null,
          error: getApiErrorMessage(
            error,
            "We couldn't load your catalogue."
          ),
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

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadCategories() {
      try {
        const result = await vendorService.getCategories({
          signal: controller.signal,
        });

        if (active) {
          setCategories(Array.isArray(result) ? result : []);
        }
      } catch {
        // Categories only power the optional filter; the table still works.
        if (active) setCategories([]);
      }
    }

    loadCategories();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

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

  // Applies a server response after deactivating a product without a refetch.
  const replaceProduct = useCallback((product) => {
    if (!product?._id) return;

    setState((previous) => ({
      ...previous,
      products: previous.products.map((item) =>
        item._id === product._id ? { ...item, ...product } : item
      ),
    }));
  }, []);

  const isStale = state.key !== requestKey;

  return {
    products: isStale ? [] : state.products,
    pagination: isStale ? null : state.pagination,
    isLoading: isStale,
    error: isStale ? null : state.error,
    notEnabled: isStale ? false : state.notEnabled,
    categories,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
    replaceProduct,
  };
}
