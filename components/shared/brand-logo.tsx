import Link from "next/link";

import { cn } from "@/lib/utils";

interface BrandLogoProps {
  href?: string;
  compact?: boolean;
  className?: string;
}

/**
 * The LegacyVault mark: a flat shield (protection) holding a keyhole (the vault).
 * Solid ink fill, no glows or gradients — matches `app/icon.svg`.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden focusable="false">
      <path
        d="M16 2.5 27 6.5v8.2c0 6.9-4.55 12.1-11 14.8C9.55 26.8 5 21.6 5 14.7V6.5L16 2.5Z"
        fill="var(--brand-blue)"
      />
      <path
        d="M16 9.6a3.6 3.6 0 0 1 1.9 6.66l.84 5.08a.68.68 0 0 1-.67.8h-4.14a.68.68 0 0 1-.67-.8l.84-5.08A3.6 3.6 0 0 1 16 9.6Z"
        fill="var(--primary-foreground)"
      />
    </svg>
  );
}

/** LegacyVault AI wordmark. `compact` shows only the vault mark (collapsed sidebar). */
export function BrandLogo({ href = "/", compact = false, className }: BrandLogoProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        className,
      )}
      aria-label="LegacyVault AI home"
    >
      <BrandMark className="size-7 shrink-0" />
      {!compact && (
        <span className="flex items-baseline gap-1.5 leading-none">
          <span className="font-heading text-[16px] font-medium tracking-tight text-foreground">
            LegacyVault
          </span>
          <span className="font-mono text-[11px] font-medium text-muted-foreground">AI</span>
        </span>
      )}
    </Link>
  );
}
