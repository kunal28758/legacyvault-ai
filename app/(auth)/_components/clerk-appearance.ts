import type { ComponentProps } from "react";
import type { SignIn, UserButton } from "@clerk/nextjs";

type Appearance = NonNullable<ComponentProps<typeof SignIn>["appearance"]>;
type UserButtonAppearance = NonNullable<ComponentProps<typeof UserButton>["appearance"]>;
export type ClerkThemeMode = "dark" | "light";

const VARIABLES: Record<ClerkThemeMode, NonNullable<Appearance["variables"]>> = {
  dark: {
    colorPrimary: "#2596ea",
    colorPrimaryForeground: "#0b0e14",
    colorBackground: "#12161f",
    colorForeground: "#eaedf2",
    colorMutedForeground: "#b4bece",
    colorInput: "#0b0e14",
    colorInputForeground: "#eaedf2",
    colorBorder: "rgba(234, 237, 242, 0.16)",
    borderRadius: "0.5rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
  light: {
    colorPrimary: "#0369a1",
    colorPrimaryForeground: "#ffffff",
    colorBackground: "#ffffff",
    colorForeground: "#111827",
    colorMutedForeground: "#4b5563",
    colorInput: "#f6f7f9",
    colorInputForeground: "#111827",
    colorBorder: "rgba(17, 24, 39, 0.18)",
    borderRadius: "0.5rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
};

/** Archival surface appearance for Clerk auth cards in dark and light themes. */
export function clerkAuthAppearanceFor(mode: ClerkThemeMode): Appearance {
  return {
    variables: VARIABLES[mode],
    elements: {
      rootBox: "w-full",
      cardBox: "w-full shadow-none",
      card: "rounded-xl border border-border bg-card p-6 sm:p-8 shadow-none",
      headerTitle: "text-xl font-medium tracking-tight text-foreground",
      headerSubtitle: "text-muted-foreground",
      formButtonPrimary: "transition-colors hover:brightness-105 shadow-none",
      socialButtonsBlockButton:
        "border border-border bg-surface text-foreground hover:bg-surface-raised shadow-none",
      socialButtonsBlockButtonText: "font-medium text-foreground",
      dividerLine: "bg-border",
      dividerText: "text-muted-foreground",
      formFieldLabel: "text-foreground",
      formFieldInput:
        "border-input bg-background text-foreground placeholder:text-muted-foreground",
      footerActionText: "text-muted-foreground",
      footerActionLink: "text-primary hover:underline",
      footerPagesLink: "text-muted-foreground hover:text-foreground",
    },
  };
}

export function clerkUserButtonAppearanceFor(mode: ClerkThemeMode): UserButtonAppearance {
  return {
    variables: VARIABLES[mode],
    elements: {
      userButtonAvatarBox: "size-8 ring-1 ring-border ring-offset-0",
    },
  };
}

export const clerkAuthAppearance: Appearance = clerkAuthAppearanceFor("dark");
