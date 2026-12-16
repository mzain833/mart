import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";

const PAGE_SIZE = 12;

const INITIAL_FILTERS = Object.freeze({
  type: "all",
  from: "",
  to: "",
  page: 1,
  limit: PAGE_SIZE,
});

const EMPTY_STATE = Object.freeze({
  key: null,
  entries: [],
  balances: null,
  pagination: null,
  error: null,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Vendor ledger for administrators. Only fetches while `enabled` is true
 * (i.e. when the Ledger tab is active).
 */
export default function useAdminVendorLedger(
  vendorId,
  { enabled = true } = {}
) {
  const [filters, setFiltersState] = useState(INITIAL_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);

  const requestKey = [
    vendorId,
    enabled ? "on" : "off",
    filters.type,
    filters.from,
    filters.to,
    filters.page,
    filters.limit,
    reloadKey,
  ].join("|");

  useEffect(() => {
    if (!enabled || !vendorId) return undefined;

    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await vendorService.getAdminVendorLedger(
          vendorId,
          {
            type: filters.type !== "all" ? filters.type : undefined,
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
          entries: result?.entries ?? [],
          balances: result?.balances ?? null,
          pagination: result?.pagination ?? null,
          error: null,
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;

        setState({
          key: requestKey,
          entries: [],
          balances: null,
          pagination: null,
          error: getApiErrorMessage(
            error,
            "We couldn't load this vendor's ledger."
          ),
        });
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [enabled, vendorId, filters, requestKey]);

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

  const isStale = enabled && state.key !== requestKey;

  return {
    entries: !enabled || isStale ? [] : state.entries,
    balances: !enabled || isStale ? null : state.balances,
    pagination: !enabled || isStale ? null : state.pagination,
    isLoading: enabled && isStale,
    error: enabled && !isStale ? state.error : null,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
  };
}
