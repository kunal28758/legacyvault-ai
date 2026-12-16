import type { Metadata } from "next";

import { isClerkConfigured } from "@/lib/config/public-env";

import { AuthNotConfigured } from "../../_components/auth-not-configured";
import { ThemedSignUp } from "../../_components/themed-auth";

export const metadata: Metadata = { title: "Create account" };

/** Clerk `<SignUp/>` themed to the design system (task T041); Clerk runs email verification. */
export default function SignUpPage() {
  if (!isClerkConfigured()) return <AuthNotConfigured mode="sign-up" />;
  return <ThemedSignUp />;
}
