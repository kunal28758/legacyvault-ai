import type { ComponentProps } from "react";
import type { SignIn, UserButton } from "@clerk/nextjs";

type Appearance = NonNullable<ComponentProps<typeof SignIn>["appearance"]>;
type UserButtonAppearance = NonNullable<ComponentProps<typeof UserButton>["appearance"]>;
export type ClerkThemeMode = "dark" | "light";

const VARIABLES: Record<ClerkThemeMode, NonNullable<Appearance["variables"]>> = {
  dark: {
    colorPrimary: "#14d38f",
    colorPrimaryForeground: "#041a13",
    colorBackground: "transparent",
    colorForeground: "#eaf6f1",
    colorMutedForeground: "#9bb7ad",
    colorInput: "#08181f",
    colorInputForeground: "#eaf6f1",
    colorBorder: "rgba(20, 211, 143, 0.24)",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
  light: {
    colorPrimary: "#047857",
    colorPrimaryForeground: "#ffffff",
    colorBackground: "transparent",
    colorForeground: "#0f172a",
    colorMutedForeground: "#475569",
    colorInput: "#f8fafc",
    colorInputForeground: "#0f172a",
    colorBorder: "rgba(4, 120, 87, 0.28)",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
};

/** 2026 obsidian-emerald glass appearance for Clerk Sign-In / Sign-Up & Google OAuth card. */
export function clerkAuthAppearanceFor(mode: ClerkThemeMode): Appearance {
  const isLight = mode === "light";
  return {
    variables: VARIABLES[mode],
    elements: {
      rootBox: "w-full",
      cardBox: "w-full shadow-none bg-transparent",
      card: "rounded-2xl bg-transparent border-none shadow-none p-5 sm:p-7",
      headerTitle: "text-xl font-semibold tracking-tight",
      headerSubtitle: "text-muted-foreground text-sm",
      formButtonPrimary:
        "cursor-pointer bg-gradient-to-r from-[#0ea5ff] to-[#14d38f] text-[#041614] font-semibold shadow-[0_10px_24px_-10px_rgba(20,211,143,0.55)] transition-[transform,filter,box-shadow] duration-150 hover:brightness-110 hover:-translate-y-[1px] active:scale-[0.98]",
      socialButtonsBlockButton: isLight
        ? "min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white text-slate-900 shadow-sm transition-[transform,background-color,border-color,box-shadow] duration-150 hover:-translate-y-[1px] hover:border-emerald-600/50 hover:bg-slate-50 active:scale-[0.98]"
        : "min-h-11 cursor-pointer rounded-xl border border-emerald-400/35 bg-white/[0.08] text-foreground shadow-[0_6px_18px_-12px_rgba(20,211,143,0.4)] transition-[transform,background-color,border-color,box-shadow] duration-150 hover:-translate-y-[1px] hover:border-emerald-400/65 hover:bg-white/[0.14] active:scale-[0.98]",
      socialButtonsBlockButtonText: isLight
        ? "font-semibold text-slate-900"
        : "font-semibold text-foreground",
      dividerLine: "bg-success/20",
      dividerText: "text-muted-foreground text-xs uppercase tracking-wider",
      formFieldLabel: "text-foreground text-xs font-medium",
      formFieldInput:
        "min-h-10 rounded-xl border-success/25 bg-background/80 text-foreground placeholder:text-muted-foreground focus:border-success focus:ring-2 focus:ring-success/25 transition-[border-color,box-shadow]",
      footer: "bg-transparent bg-none",
      footerAction: "bg-transparent border-none",
      footerActionText: "text-muted-foreground",
      footerActionLink: "text-success hover:text-success/80 font-semibold",
    },
  };
}

export function clerkUserButtonAppearanceFor(mode: ClerkThemeMode): UserButtonAppearance {
  const isLight = mode === "light";
  return {
    variables: {
      ...VARIABLES[mode],
      colorBackground: isLight ? "#ffffff" : "#0b1526",
      colorPrimary: isLight ? "#0369a1" : "#0ea5ff",
      colorBorder: isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(148, 163, 184, 0.2)",
    },
    elements: {
      userButtonAvatarBox: "size-8 ring-2 ring-primary/35 ring-offset-0",
      userButtonPopoverCard: isLight
        ? "bg-white border border-slate-200 shadow-xl rounded-2xl"
        : "bg-[#0b1526] border border-white/15 shadow-2xl rounded-2xl",
      userButtonPopoverMain: isLight ? "bg-white" : "bg-[#0b1526]",
      userButtonPopoverFooter: isLight
        ? "bg-slate-50 border-t border-slate-200"
        : "bg-[#08111f] border-t border-white/10",
      userButtonPopoverActionButton: isLight ? "hover:bg-slate-100" : "hover:bg-white/10",
    },
  };
}

export const clerkAuthAppearance: Appearance = clerkAuthAppearanceFor("dark");
