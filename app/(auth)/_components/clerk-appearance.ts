import type { ComponentProps } from "react";
import type { SignIn, UserButton } from "@clerk/nextjs";

type Appearance = NonNullable<ComponentProps<typeof SignIn>["appearance"]>;
type UserButtonAppearance = NonNullable<ComponentProps<typeof UserButton>["appearance"]>;
export type ClerkThemeMode = "dark" | "light";

const VARIABLES: Record<ClerkThemeMode, NonNullable<Appearance["variables"]>> = {
  dark: {
    colorPrimary: "#0ea5ff",
    colorPrimaryForeground: "#04121f",
    colorBackground: "#0c1628",
    colorForeground: "#eaf1fb",
    colorMutedForeground: "#9cb0cc",
    colorInput: "#0f1b30",
    colorInputForeground: "#eaf1fb",
    colorBorder: "rgba(160, 190, 230, 0.24)",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
  light: {
    colorPrimary: "#0369a1",
    colorPrimaryForeground: "#ffffff",
    colorBackground: "#ffffff",
    colorForeground: "#0f172a",
    colorMutedForeground: "#475569",
    colorInput: "#f8fafc",
    colorInputForeground: "#0f172a",
    colorBorder: "#94a3b8",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
};

/** Adaptive glassmorphism appearance for Clerk auth cards in dark & light themes. */
export function clerkAuthAppearanceFor(mode: ClerkThemeMode): Appearance {
  return {
    variables: VARIABLES[mode],
    elements: {
      rootBox: "w-full",
      cardBox: "w-full shadow-none",
      card: "glass-highlight rounded-2xl border border-glass-border p-6 sm:p-8 shadow-elevated",
      headerTitle: "text-xl font-semibold tracking-tight",
      headerSubtitle: "text-muted-foreground",
      formButtonPrimary:
        "shadow-cta transition-[filter,box-shadow] hover:brightness-110 hover:shadow-glow-blue",
      socialButtonsBlockButton:
        "border border-glass-border bg-surface text-foreground hover:bg-surface/80",
      socialButtonsBlockButtonText: "font-medium text-foreground",
      dividerLine: "bg-border",
      dividerText: "text-muted-foreground",
      formFieldLabel: "text-foreground",
      formFieldInput:
        "border-border bg-background text-foreground placeholder:text-muted-foreground",
      footerActionText: "text-muted-foreground",
      footerActionLink: "text-primary hover:text-primary/80",
    },
  };
}

export function clerkUserButtonAppearanceFor(mode: ClerkThemeMode): UserButtonAppearance {
  return {
    variables: VARIABLES[mode],
    elements: {
      userButtonAvatarBox: "size-8 ring-2 ring-primary/30 ring-offset-0",
    },
  };
}

export const clerkAuthAppearance: Appearance = clerkAuthAppearanceFor("dark");
