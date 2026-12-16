import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../services/vendorService";

const PAGE_SIZE = 12;

const INITIAL_FILTERS = Object.freeze({
  from: "",
  to: "",
  page: 1,
  limit: PAGE_SIZE,
});

const EMPTY_STATE = Object.freeze({
  key: null,
  payouts: [],
  balances: null,
  pagination: null,
  error: null,
  notEnabled: false,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Paginated vendor payouts with a date-range filter. The server returns fresh
 * balances with every page so the summary can show the paid total.
 */
export default function useVendorPayouts() {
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
        const result = await vendorService.getPayouts(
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
          balances: result?.balances ?? null,
          pagination: result?.pagination ?? null,
          error: null,
          notEnabled: false,
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;

        setState({
          key: requestKey,
          payouts: [],
          balances: null,
          pagination: null,
          error: getApiErrorMessage(error, "We couldn't load your payouts."),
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

  const isStale = state.key !== requestKey;

  return {
    payouts: isStale ? [] : state.payouts,
    balances: isStale ? null : state.balances,
    pagination: isStale ? null : state.pagination,
    isLoading: isStale,
    error: isStale ? null : state.error,
    notEnabled: isStale ? false : state.notEnabled,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
  };
}
