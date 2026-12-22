import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { Providers } from "@/components/providers";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

// Display face for headings and headline numbers (weights kept restrained: 400–600).
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "LegacyVault AI",
    template: "%s · LegacyVault AI",
  },
  description:
    "Security-first legal-tech platform to organize, protect and transfer your digital and physical legacy to the people you trust.",
  applicationName: "LegacyVault AI",
  icons: { icon: "/favicon.ico" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0e14" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
  ],
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

/**
 * Root layout (task T017). Dark-first theme is expressed through the `data-theme`
 * attribute (managed by next-themes in <Providers>); `suppressHydrationWarning`
 * covers the attribute swap on first paint. <ClerkProvider> wraps the tree as soon
 * as the publishable key exists (T195); without it the app still boots so the
 * public landing page and local tooling work (docs/DEPLOYMENT.md § Clerk).
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  // Per-request CSP nonce injected by proxy.ts; next-themes needs it for its inline theme script.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      data-theme="dark"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} ${spaceGrotesk.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
