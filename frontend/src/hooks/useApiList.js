import { useCallback, useEffect, useRef, useState } from "react";

import { getApiErrorMessage } from "../lib/apiErrors";

const isAbortError = (error, signal) =>
  signal?.aborted ||
  error?.code === "ERR_CANCELED" ||
  error?.name === "CanceledError";

/**
 * Fetches a paginated API resource and exposes loading, error, params,
 * refetch and page controls. The fetcher receives (params, { signal }) and
 * must return the API `data` payload.
 */
export default function useApiList(
  fetcher,
  { initialParams = {}, enabled = true } = {}
) {
  const [params, setParamsState] = useState(initialParams);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({
    data: null,
    isLoading: enabled,
    error: null,
  });

  const fetcherRef = useRef(fetcher);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await fetcherRef.current(params, {
          signal: controller.signal,
        });

        if (active) {
          setState({ data: result, isLoading: false, error: null });
        }
      } catch (error) {
        if (!active || isAbortError(error, controller.signal)) {
          return;
        }

        setState({
          data: null,
          isLoading: false,
          error: getApiErrorMessage(error),
        });
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [params, reloadKey, enabled]);

  const setParams = useCallback((updates = {}) => {
    setParamsState((previous) => ({
      ...previous,
      ...updates,
      ...(updates.page === undefined ? { page: 1 } : {}),
    }));
  }, []);

  const setPage = useCallback((page) => {
    setParamsState((previous) => ({ ...previous, page }));
  }, []);

  const refetch = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  return {
    ...state,
    params,
    setParams,
    setPage,
    refetch,
  };
}
