import { useCallback, useEffect, useState } from "react";

import { getApiErrorMessage } from "../../../lib/apiErrors";
import vendorService from "../services/vendorService";

const isAbortError = (error) =>
  error?.code === "ERR_CANCELED" || error?.name === "CanceledError";

/**
 * Loads the signed-in vendor's profile record. The vendor is resolved
 * server-side from the session, so no vendor id is ever sent.
 */
export default function useVendorProfile() {
  const [profile, setProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notEnabled, setNotEnabled] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const data = await vendorService.getProfile({
          signal: controller.signal,
        });

        if (!active) return;

        setProfile(data ?? null);
        setError(null);
        setNotEnabled(false);
        setIsLoading(false);
      } catch (requestError) {
        if (!active || isAbortError(requestError)) return;

        setProfile(null);
        setError(
          getApiErrorMessage(requestError, "We couldn't load your profile.")
        );
        setNotEnabled(requestError?.response?.status === 404);
        setIsLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  const refetch = useCallback(() => {
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  return {
    profile,
    isLoading,
    error,
    notEnabled,
    refetch,
    setProfile,
  };
}
