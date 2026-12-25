"use client";

import { useEffect } from "react";

const INTERACTIVE_SELECTOR =
  'button, a, [role="button"], [role="tab"], [role="menuitem"], summary, [data-slot="switch"], [data-slot="checkbox"]';

/**
 * Lightweight global click/tap ripple feedback (single passive listener on document,
 * zero per-button listeners, pure GPU scale/opacity ring, auto-removed on animationend).
 */
export function ClickRipple() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target as Element | null;
      if (!target || !target.closest(INTERACTIVE_SELECTOR)) return;

      const dot = document.createElement("span");
      dot.className = "lv-click-ripple";
      dot.setAttribute("aria-hidden", "true");
      dot.style.left = `${event.clientX}px`;
      dot.style.top = `${event.clientY}px`;
      document.body.appendChild(dot);

      const cleanup = () => dot.remove();
      dot.addEventListener("animationend", cleanup, { once: true });
      window.setTimeout(cleanup, 500);
    };

    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  return null;
}
