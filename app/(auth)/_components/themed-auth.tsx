"use client";

import { SignIn, SignUp } from "@clerk/nextjs";
import { useTheme } from "next-themes";

import { Skeleton } from "@/components/ui/skeleton";
import { useMounted } from "@/hooks/use-mounted";

import { clerkAuthAppearanceFor } from "./clerk-appearance";

function AuthCardFallback() {
  return (
    <div className="space-y-4 p-6 sm:p-7" role="status" aria-label="Loading sign-in">
      <div className="space-y-2 text-center">
        <Skeleton className="mx-auto h-6 w-48" />
        <Skeleton className="mx-auto h-4 w-64 max-w-full" />
      </div>
      <Skeleton className="h-11 w-full rounded-xl" />
      <Skeleton className="h-px w-full" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>
      <Skeleton className="h-11 w-full rounded-xl" />
      <span className="sr-only">Loading authentication form…</span>
    </div>
  );
}

/** Theme-aware Clerk auth forms matching dark & light mode dynamically. */
export function ThemedSignIn() {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  const mode = mounted && resolvedTheme === "light" ? "light" : "dark";
  return (
    <SignIn
      appearance={clerkAuthAppearanceFor(mode)}
      fallback={<AuthCardFallback />}
      signUpUrl="/sign-up"
      forceRedirectUrl="/dashboard"
    />
  );
}

export function ThemedSignUp() {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  const mode = mounted && resolvedTheme === "light" ? "light" : "dark";
  return (
    <SignUp
      appearance={clerkAuthAppearanceFor(mode)}
      fallback={<AuthCardFallback />}
      signInUrl="/sign-in"
      forceRedirectUrl="/onboarding"
    />
  );
}
