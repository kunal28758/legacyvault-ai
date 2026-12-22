import type { ReactNode } from "react";

import { BrandMark } from "@/components/shared/brand-logo";

/**
 * Public recipient shell.
 *
 * Deliberately bare: the people who land here are not LegacyVault users, are
 * often not expecting the visit, and have exactly one thing to do. Only the
 * flat brand mark anchors trust; no navigation, no sign-in prompts, nothing to sell.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex flex-1 flex-col bg-gradient-surface">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-2.5 px-4 pt-8 sm:pt-10">
        <BrandMark className="size-6 shrink-0" />
        <span className="font-heading text-sm font-medium tracking-tight text-foreground">
          LegacyVault
        </span>
      </div>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8 sm:py-12">
        {children}
      </main>
      <footer className="border-t border-border px-4 py-6 text-center text-xs text-muted-foreground">
        Shared through LegacyVault. This page is read-only and the link expires.
      </footer>
    </div>
  );
}
