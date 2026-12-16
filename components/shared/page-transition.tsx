"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

/**
 * GPU-composited route transition wrapper (task T164, UX-010): crisp fade + slight
 * rise keyed by pathname without hiding SSR content or shipping JS animation overhead.
 */
export function PageTransition({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  return (
    <div key={pathname} className={cn("flex-1 animate-page-enter", className)}>
      {children}
    </div>
  );
}

/**
 * Lightweight IntersectionObserver reveal for offscreen marketing sections.
 * Above-the-fold and reduced-motion views stay immediately visible; sections
 * scrolled into view reveal smoothly on GPU transform/opacity without React
 * re-renders or heavy JS animation runtimes.
 */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (reduced || !el || typeof IntersectionObserver !== "function") return;
    if (el.getBoundingClientRect().top <= window.innerHeight + 60) return;

    el.dataset.revealPending = "true";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          delete el.dataset.revealPending;
          el.classList.add("animate-fade-up");
          observer.disconnect();
        }
      },
      { rootMargin: "120px 0px", threshold: 0.01 },
    );
    observer.observe(el);
    return () => {
      delete el.dataset.revealPending;
      observer.disconnect();
    };
  }, [reduced]);

  return (
    <div
      ref={ref}
      style={delay && !reduced ? { animationDelay: `${Math.min(delay, 0.35)}s` } : undefined}
      className={className}
    >
      {children}
    </div>
  );
}

export function StaggerGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
}) {
  return <div className={cn("stagger", className)}>{children}</div>;
}

export function StaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}
