import { useEffect, useState } from "react";

const prefersReducedMotion = () => {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }

  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
};

/**
 * Counts from 0 to the target value with requestAnimationFrame.
 * Returns the target immediately for non-numeric values, when disabled,
 * or when the visitor prefers reduced motion.
 */
export default function useCountUp(target, { duration = 800, enabled = true } = {}) {
  const numericTarget = Number(target);
  const canAnimate =
    enabled && Number.isFinite(numericTarget) && !prefersReducedMotion();

  const [value, setValue] = useState(canAnimate ? 0 : numericTarget);

  useEffect(() => {
    if (!canAnimate) {
      return undefined;
    }

    let frameId;
    const startedAt = performance.now();

    const tick = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);

      setValue(Math.round(numericTarget * eased));

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frameId);
  }, [numericTarget, duration, canAnimate]);

  return canAnimate ? value : numericTarget;
}
