import { useEffect, useState } from "react";

import vendorService from "../services/vendorService";

/**
 * Loads the public category list used by the product form.
 * Failures are surfaced as `error` so the form can explain why it is blocked.
 */
export default function useVendorCategories() {
  const [categories, setCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await vendorService.getCategories({
          signal: controller.signal,
        });

        if (!active) return;

        setCategories(Array.isArray(result) ? result : []);
        setError("");
        setIsLoading(false);
      } catch (requestError) {
        if (
          !active ||
          requestError?.code === "ERR_CANCELED" ||
          requestError?.name === "CanceledError"
        ) {
          return;
        }

        setCategories([]);
        setError("Categories couldn't be loaded. Please retry.");
        setIsLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  return {
    categories,
    isLoading,
    error,
    reload: () => {
      setIsLoading(true);
      setError("");
      setReloadKey((key) => key + 1);
    },
  };
}
