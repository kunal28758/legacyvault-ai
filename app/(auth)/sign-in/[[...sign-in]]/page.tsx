import type { Metadata } from "next";

import { isClerkConfigured } from "@/lib/config/public-env";

import { AuthNotConfigured } from "../../_components/auth-not-configured";
import { ThemedSignIn } from "../../_components/themed-auth";

export const metadata: Metadata = { title: "Sign in" };

/** Clerk `<SignIn/>` themed to the design system (task T040). */
export default function SignInPage() {
  if (!isClerkConfigured()) return <AuthNotConfigured mode="sign-in" />;
  return <ThemedSignIn />;
}
