import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../services/vendorService";

export const DASHBOARD_RANGES = Object.freeze([
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "all", label: "All time", days: 0 },
]);

const getRangeParams = (range) => {
  const option =
    DASHBOARD_RANGES.find((item) => item.value === range) ||
    DASHBOARD_RANGES[1];

  if (!option.days) {
    return {};
  }

  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - (option.days - 1));
  from.setHours(0, 0, 0, 0);

  return { from: from.toISOString(), to: to.toISOString() };
};

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

const isNotFound = (result) => result?.reason?.response?.status === 404;

const EMPTY_STATE = Object.freeze({
  key: null,
  stats: null,
  balances: null,
  orders: [],
  error: null,
  notEnabled: false,
  warnings: [],
});

/**
 * Loads the vendor dashboard payload: stats for the selected range, ledger
 * balances and the most recent orders. Stats failures are fatal; balances and
 * recent orders degrade to a warning so the page still renders.
 *
 * Results are tagged with the request key so a range change immediately reads
 * as "loading" without a state update inside the effect body.
 */
export default function useVendorDashboard(range) {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(EMPTY_STATE);

  const requestKey = `${range}:${reloadKey}`;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const params = getRangeParams(range);

    async function load() {
      const [statsResult, ledgerResult, ordersResult] =
        await Promise.allSettled([
          vendorService.getStats(params, { signal: controller.signal }),
          vendorService.getLedger(
            { page: 1, limit: 1 },
            { signal: controller.signal }
          ),
          vendorService.getOrders(
            { page: 1, limit: 5, sort: "newest" },
            { signal: controller.signal }
          ),
        ]);

      if (!active) return;

      if (statsResult.status === "rejected") {
        if (isAbortError(statsResult.reason)) return;

        setState({
          key: requestKey,
          stats: null,
          balances: null,
          orders: [],
          error: getApiErrorMessage(
            statsResult.reason,
            "We couldn't load your dashboard."
          ),
          notEnabled: isNotFound(statsResult),
          warnings: [],
        });
        return;
      }

      const warnings = [];

      if (ledgerResult.status === "rejected") {
        warnings.push("Your payout balance could not be loaded.");
      }

      if (ordersResult.status === "rejected") {
        warnings.push("Recent orders could not be loaded.");
      }

      setState({
        key: requestKey,
        stats: statsResult.value ?? null,
        balances:
          ledgerResult.status === "fulfilled"
            ? ledgerResult.value?.balances ?? null
            : null,
        orders:
          ordersResult.status === "fulfilled"
            ? ordersResult.value?.orders ?? []
            : [],
        error: null,
        notEnabled: false,
        warnings,
      });
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [range, requestKey]);

  const refetch = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const isStale = state.key !== requestKey;

  return {
    stats: isStale ? null : state.stats,
    balances: isStale ? null : state.balances,
    orders: isStale ? [] : state.orders,
    isLoading: isStale,
    error: isStale ? null : state.error,
    notEnabled: isStale ? false : state.notEnabled,
    warnings: isStale ? [] : state.warnings,
    refetch,
  };
}
