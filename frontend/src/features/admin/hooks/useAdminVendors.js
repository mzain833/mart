import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";

export const VENDOR_STATUS_TABS = Object.freeze([
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "suspended", label: "Suspended" },
  { value: "rejected", label: "Rejected" },
]);

const PAGE_SIZE = 12;

const INITIAL_FILTERS = Object.freeze({
  status: "all",
  search: "",
  page: 1,
  limit: PAGE_SIZE,
});

const EMPTY_STATE = Object.freeze({
  key: null,
  vendors: [],
  pagination: null,
  error: null,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Paginated vendor directory for administrators. Also loads per-status counts
 * using lightweight limit=1 queries because the list endpoint does not return
 * them; a failed count request simply hides that tab's count.
 */
export default function useAdminVendors() {
  const [filters, setFiltersState] = useState(INITIAL_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);
  const [counts, setCounts] = useState(null);

  const requestKey = [
    filters.status,
    filters.search,
    filters.page,
    filters.limit,
    reloadKey,
  ].join("|");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await vendorService.getAdminVendors(
          {
            status: filters.status !== "all" ? filters.status : undefined,
            search: filters.search || undefined,
            page: filters.page,
            limit: filters.limit,
          },
          { signal: controller.signal }
        );

        if (!active) return;

        setState({
          key: requestKey,
          vendors: result?.vendors ?? [],
          pagination: result?.pagination ?? null,
          error: null,
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;

        setState({
          key: requestKey,
          vendors: [],
          pagination: null,
          error: getApiErrorMessage(error, "We couldn't load vendors."),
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

    async function loadCounts() {
      const results = await Promise.allSettled(
        VENDOR_STATUS_TABS.map((tab) =>
          vendorService.getAdminVendors(
            {
              status: tab.value !== "all" ? tab.value : undefined,
              page: 1,
              limit: 1,
            },
            { signal: controller.signal }
          )
        )
      );

      if (!active) return;

      const next = {};

      results.forEach((result, index) => {
        const status = VENDOR_STATUS_TABS[index].value;
        next[status] =
          result.status === "fulfilled"
            ? result.value?.pagination?.total ?? null
            : null;
      });

      if (Object.values(next).some((count) => count !== null)) {
        setCounts(next);
      }
    }

    loadCounts();

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  const updateFilters = useCallback((updates = {}) => {
    setFiltersState((previous) => ({
      ...previous,
      ...updates,
      ...(updates.page === undefined ? { page: 1 } : {}),
    }));
  }, []);

  const setStatus = useCallback((status) => {
    setFiltersState((previous) => ({
      ...previous,
      status,
      page: 1,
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

  const isStale = state.key !== requestKey;

  return {
    vendors: isStale ? [] : state.vendors,
    pagination: isStale ? null : state.pagination,
    isLoading: isStale,
    error: isStale ? null : state.error,
    counts,
    filters,
    updateFilters,
    setStatus,
    clearFilters,
    setPage,
    refresh,
  };
}
