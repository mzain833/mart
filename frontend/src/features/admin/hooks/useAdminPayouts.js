import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";

const PAGE_SIZE = 10;

const INITIAL_FILTERS = Object.freeze({
  from: "",
  to: "",
  page: 1,
  limit: PAGE_SIZE,
});

const EMPTY_STATE = Object.freeze({
  key: null,
  payouts: [],
  pagination: null,
  error: null,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Paginated payouts across every vendor with a recorded-date range filter.
 * The server sorts newest first and returns vendor names/slugs on each row.
 */
export default function useAdminPayouts() {
  const [filters, setFiltersState] = useState(INITIAL_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);

  const requestKey = [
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
        const result = await vendorService.getAdminPayouts(
          {
            from: filters.from || undefined,
            to: filters.to || undefined,
            page: filters.page,
            limit: filters.limit,
          },
          { signal: controller.signal }
        );

        if (!active) return;

        setState({
          key: requestKey,
          payouts: result?.payouts ?? [],
          pagination: result?.pagination ?? null,
          error: null,
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;

        setState({
          key: requestKey,
          payouts: [],
          pagination: null,
          error: getApiErrorMessage(
            error,
            "We couldn't load vendor payouts."
          ),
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

  const isStale = state.key !== requestKey;

  return {
    payouts: isStale ? [] : state.payouts,
    pagination: isStale ? null : state.pagination,
    isLoading: isStale,
    error: isStale ? null : state.error,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
  };
}
