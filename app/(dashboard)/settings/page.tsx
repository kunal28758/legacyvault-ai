import type { Metadata } from "next";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { getOptionalUser } from "@/lib/auth/require-user";
import { isClerkConfigured } from "@/lib/config/public-env";

import { SettingsView, type SettingsUser } from "./_components/settings-view";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const appUser = await getOptionalUser();
  // Avatar hydrates client-side via Clerk useUser() so SSR never blocks on Clerk's API.
  const user: SettingsUser = {
    name: appUser?.name || "Account",
    email: appUser?.email ?? null,
    imageUrl: null,
  };
  return (
    <Suspense fallback={<PageSkeleton stats={0} />}>
      <SettingsView user={user} clerkEnabled={isClerkConfigured()} />
    </Suspense>
  );
}
