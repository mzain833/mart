import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../../vendor/services/vendorService";

const EMPTY_STATE = Object.freeze({
  key: null,
  vendorId: null,
  vendor: null,
  error: null,
  notFound: false,
});

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Loads one vendor's admin record (flat object with nested balances).
 * Refreshing keeps the previously loaded vendor visible while the new copy
 * loads so action dialogs do not flash the whole page back to skeletons.
 */
export default function useAdminVendor(vendorId) {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const requestKey = [vendorId, reloadKey].join("|");

  useEffect(() => {
    if (!vendorId) return undefined;

    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const vendor = await vendorService.getAdminVendorById(vendorId, {
          signal: controller.signal,
        });

        if (!active) return;

        setState({
          key: requestKey,
          vendorId,
          vendor: vendor ?? null,
          error: null,
          notFound: false,
        });
        setIsRefreshing(false);
      } catch (error) {
        if (!active || isAbortError(error)) return;

        const status = error?.response?.status;

        setState((previous) => ({
          key: requestKey,
          vendorId,
          vendor:
            status === 404 || previous.vendorId !== vendorId
              ? null
              : previous.vendor,
          error:
            status === 404
              ? null
              : getApiErrorMessage(error, "We couldn't load this vendor."),
          notFound: status === 404,
        }));
        setIsRefreshing(false);
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [vendorId, reloadKey, requestKey]);

  const refresh = useCallback(() => {
    setIsRefreshing(true);
    setReloadKey((key) => key + 1);
  }, []);

  const sameVendor = state.vendorId === vendorId;
  const isStale = state.key !== requestKey;
  const vendor = sameVendor ? state.vendor : null;
  const initialLoading = isStale && !vendor;

  return {
    vendor,
    isLoading: initialLoading,
    isRefreshing,
    error: sameVendor && !initialLoading ? state.error : null,
    notFound: sameVendor && !initialLoading ? state.notFound : false,
    refresh,
  };
}
