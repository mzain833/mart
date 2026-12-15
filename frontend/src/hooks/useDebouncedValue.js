import { useEffect, useState } from "react";

/**
 * Returns a value that only updates after it has stopped changing for
 * `delay` milliseconds. Used by search inputs to avoid a request per key.
 */
export default function useDebouncedValue(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => clearTimeout(timeoutId);
  }, [value, delay]);

  return debouncedValue;
}
