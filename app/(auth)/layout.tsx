import type { ReactNode } from "react";
import { preconnect } from "react-dom";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@clerk/nextjs/server";

import { AuthLayout } from "@/components/layout/auth-layout";
import { ClerkShell } from "@/components/layout/clerk-shell";
import { isClerkConfigured } from "@/lib/config/public-env";

function clerkFapiOrigin(): string | null {
  const encoded =
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.match(/^pk_(?:test|live)_(.+)$/)?.[1];
  if (!encoded) return null;
  const host = Buffer.from(encoded, "base64").toString("utf8").replace(/\$$/, "");
  return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : null;
}

/** Auth route group (task T047): signed-in visitors go straight to the dashboard. */
export default async function AuthGroupLayout({ children }: { children: ReactNode }) {
  await connection();
  if (isClerkConfigured()) {
    const origin = clerkFapiOrigin();
    if (origin) preconnect(origin, { crossOrigin: "anonymous" });
    const { userId } = await auth();
    if (userId) redirect("/dashboard");
  }
  return (
    <ClerkShell>
      <AuthLayout>{children}</AuthLayout>
    </ClerkShell>
  );
}
