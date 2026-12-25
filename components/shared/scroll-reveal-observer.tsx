"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const SELECTOR =
  ".scroll-reveal, .scroll-reveal-3d, .scroll-reveal-scale, .scroll-reveal-left, .scroll-reveal-right, .scroll-lane-left, .scroll-lane-right, .scroll-lane-center";

/**
 * Progressive IntersectionObserver fallback strictly for browsers without native
 * CSS `animation-timeline: view()` (Firefox / older Safari). Zero scroll listeners.
 */
export function ScrollRevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof CSS !== "undefined" && CSS.supports("animation-timeline", "view()")) return;

    const nodes = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR));
    if (!nodes.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-scroll-obs", "in");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -4% 0px" },
    );

    const vh = window.innerHeight;
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.top < vh * 0.96) {
        node.setAttribute("data-scroll-obs", "in");
      } else {
        node.setAttribute("data-scroll-obs", "pending");
        observer.observe(node);
      }
    }

    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
