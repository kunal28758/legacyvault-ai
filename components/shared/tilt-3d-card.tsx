"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Interactive GPU-composited 3D pointer-tilt card with moving specular sheen.
 * Uses CSS custom properties + requestAnimationFrame (zero React re-renders,
 * desktop fine-pointer only, zero cost on mobile touch & reduced-motion).
 */
export function Tilt3DCard({
  children,
  className,
  maxTilt = 6,
  glare = true,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  glare?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);

  const reset = () => {
    const el = ref.current;
    if (!el) return;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    el.style.setProperty("--lv-rx", "0deg");
    el.style.setProperty("--lv-ry", "0deg");
    el.style.setProperty("--lv-ga", "0");
  };

  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * 2 * maxTilt;
    const ry = (px - 0.5) * 2 * maxTilt;

    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      el.style.setProperty("--lv-rx", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--lv-ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--lv-gx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--lv-gy", `${(py * 100).toFixed(1)}%`);
      el.style.setProperty("--lv-ga", "1");
    });
  };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={reset}
      onPointerCancel={reset}
      className={cn("lv-tilt-3d relative", className)}
    >
      {children}
      {glare && (
        <span
          aria-hidden
          className="lv-tilt-glare pointer-events-none absolute inset-0 z-20 rounded-[inherit]"
        />
      )}
    </div>
  );
}
