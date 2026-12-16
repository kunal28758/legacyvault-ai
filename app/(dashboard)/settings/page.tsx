import type { Metadata } from "next";
import { Suspense } from "react";
import { currentUser } from "@clerk/nextjs/server";

import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { getOptionalUser } from "@/lib/auth/require-user";
import { isClerkConfigured } from "@/lib/config/public-env";

import { SettingsView, type SettingsUser } from "./_components/settings-view";

export const metadata: Metadata = { title: "Settings" };

async function readAvatarQuickly(): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const clerkUser = await Promise.race([
      currentUser().catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 350);
      }),
    ]);
    return clerkUser?.hasImage ? clerkUser.imageUrl : null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default async function SettingsPage() {
  const [appUser, imageUrl] = await Promise.all([getOptionalUser(), readAvatarQuickly()]);
  const user: SettingsUser = {
    name: appUser?.name || "Account",
    email: appUser?.email ?? null,
    imageUrl,
  };
  return (
    <Suspense fallback={<PageSkeleton stats={0} />}>
      <SettingsView user={user} clerkEnabled={isClerkConfigured()} />
    </Suspense>
  );
}
