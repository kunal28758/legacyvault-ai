"use client";

import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

/**
 * Lightweight route transition wrapper: crisp opacity/transform fade keyed by
 * pathname without hiding SSR content or shipping JS animation overhead.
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
 * Structural wrapper preserved for callers. Sections remain visible on first
 * paint so fast scroll jumps, printing, and full-page captures never hit blank
 * opacity:0 bands.
 */
export function Reveal({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return <div className={cn("scroll-reveal", className)}>{children}</div>;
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
