import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";

import { isClerkConfigured } from "@/lib/config/public-env";

/**
 * Scopes the Clerk client SDK + FAPI runtime strictly to routes that render
 * interactive Clerk flows (`(auth)`, `(onboarding)`, `(dashboard)`), keeping the
 * public landing page and read-only external portals fast and lightweight.
 */
export function ClerkShell({ children }: { children: ReactNode }) {
  if (!isClerkConfigured()) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider
      dynamic
      appearance={{
        variables: {
          colorPrimary: "#0ea5ff",
          colorBackground: "#0c1628",
          colorForeground: "#eaf1fb",
          colorInput: "#0f1b30",
          colorInputForeground: "#eaf1fb",
          colorBorder: "rgba(160, 190, 230, 0.14)",
          borderRadius: "0.75rem",
        },
      }}
      localization={{
        signIn: {
          start: {
            title: "Sign in to LegacyVault AI",
            subtitle: "Welcome back — your vault is protected and waiting.",
          },
        },
        signUp: {
          start: {
            title: "Create your LegacyVault AI account",
            subtitle: "Secure your legacy in a private, encrypted vault.",
          },
        },
      }}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
    >
      {children}
    </ClerkProvider>
  );
}
