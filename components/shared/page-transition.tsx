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
const REVEAL_CLASS = {
  up: "scroll-reveal",
  depth: "scroll-reveal-3d",
  scale: "scroll-reveal-scale",
  left: "scroll-reveal-left",
  right: "scroll-reveal-right",
  laneLeft: "scroll-lane-left",
  laneRight: "scroll-lane-right",
  laneCenter: "scroll-lane-center",
  parallax: "scroll-parallax-slow",
} as const;

export function Reveal({
  children,
  className,
  variant = "up",
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  variant?: keyof typeof REVEAL_CLASS;
}) {
  return <div className={cn(REVEAL_CLASS[variant], "w-full", className)}>{children}</div>;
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
