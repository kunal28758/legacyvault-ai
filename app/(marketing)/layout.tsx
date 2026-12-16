import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";

import { isClerkConfigured } from "@/lib/config/public-env";

import { SiteFooter } from "./_components/site-footer";
import { SiteNavbar } from "./_components/site-navbar";

/** Public marketing shell: sticky glass navbar + footer with the legal-tech disclaimer. */
export default async function MarketingLayout({ children }: { children: ReactNode }) {
  let isSignedIn = false;
  if (isClerkConfigured()) {
    try {
      const { userId } = await auth();
      isSignedIn = Boolean(userId);
    } catch {
      isSignedIn = false;
    }
  }
  return (
    <div className="relative flex flex-1 flex-col bg-gradient-surface">
      <SiteNavbar isSignedIn={isSignedIn} />
      <main className="flex flex-1 flex-col">{children}</main>
      <SiteFooter />
    </div>
  );
}
