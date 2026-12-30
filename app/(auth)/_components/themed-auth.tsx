"use client";

import { SignIn, SignUp } from "@clerk/nextjs";
import { useTheme } from "next-themes";

import { useMounted } from "@/hooks/use-mounted";

import { clerkAuthAppearanceFor } from "./clerk-appearance";

/** Theme-aware Clerk auth forms matching dark & light mode dynamically. */
export function ThemedSignIn() {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  const mode = mounted && resolvedTheme === "light" ? "light" : "dark";
  return (
    <SignIn
      appearance={clerkAuthAppearanceFor(mode)}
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
      signInUrl="/sign-in"
      forceRedirectUrl="/onboarding"
    />
  );
}
