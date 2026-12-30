"use client";

import { useEffect, useRef } from "react";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

/**
 * Counts up to a real number once it arrives. Purely presentational: updates
 * textContent directly via ref so the animation runs at 60/120fps with zero
 * React re-renders. Assistive technology always reads the exact final value.
 */
export function CountUp({ value, durationMs = 900 }: { value: number; durationMs?: number }) {
  const reduced = useReducedMotion();
  const spanRef = useRef<HTMLSpanElement>(null);
  const from = useRef(0);

  useEffect(() => {
    const node = spanRef.current;
    if (!node) return;
    if (reduced) {
      from.current = value;
      node.textContent = value.toLocaleString("en-IN");
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - progress) ** 3;
      const current = Math.round(origin + (value - origin) * eased);
      node.textContent = current.toLocaleString("en-IN");
      if (progress < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs, reduced]);

  return (
    <>
      <span ref={spanRef} aria-hidden>
        {(reduced ? value : 0).toLocaleString("en-IN")}
      </span>
      <span className="sr-only">{value.toLocaleString("en-IN")}</span>
    </>
  );
}
