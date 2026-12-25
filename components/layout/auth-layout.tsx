import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck, Sparkles } from "lucide-react";

import { AuthVault3D } from "@/components/auth/auth-vault-3d";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Tilt3DCard } from "@/components/shared/tilt-3d-card";

/**
 * 2026 Split-screen obsidian-emerald glass auth layout inspired by modern
 * Linear / Supabase / Clerk templates. Desktop showcases our animated pure-CSS/SVG
 * 3D Armored Vault Portal; mobile stays compact, balanced, and zero-overflow.
 */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-gradient-surface lg:flex-row">
      {/* Subtle architectural grid & ambient emerald-sapphire pool */}
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-grid opacity-45" />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "radial-gradient(52% 48% at 14% 12%, color-mix(in oklch, var(--success) 26%, transparent), transparent 72%), radial-gradient(46% 42% at 88% 86%, color-mix(in oklch, var(--brand-blue) 22%, transparent), transparent 72%)",
        }}
      />

      <aside className="relative z-10 flex flex-col justify-between gap-6 px-4 pt-5 pb-3 sm:px-6 sm:pt-7 lg:w-[48%] lg:gap-8 lg:p-10 xl:p-12">
        <div className="flex items-center justify-between gap-3">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-glass-border bg-surface/40 px-3 text-sm text-muted-foreground transition-colors hover:border-success/35 hover:text-foreground lg:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back
          </Link>
        </div>

        {/* Desktop 3D Vault glass showcase panel */}
        <div className="hidden flex-1 flex-col justify-between rounded-3xl border border-success/20 bg-card/45 p-8 backdrop-blur-xl lg:flex xl:p-10">
          <div className="space-y-4">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs font-medium text-success">
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex size-full animate-status-halo rounded-full bg-success" />
                <span className="relative inline-flex size-2 rounded-full bg-success" />
              </span>
              Encrypted Vault Gateway
            </span>
            <h2 className="font-heading text-3xl leading-[1.08] font-semibold tracking-tight xl:text-4xl">
              Secure your legacy.{" "}
              <span className="animate-gradient-drift text-gradient-brand">
                Built for generations.
              </span>
            </h2>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
              One private workspace for your will, assets, documents, and family wishes — protected
              by multi-layer encryption and step-up verification.
            </p>
          </div>

          <Tilt3DCard maxTilt={8} className="my-4 rounded-2xl">
            <AuthVault3D />
          </Tilt3DCard>

          <ul className="grid gap-2.5 text-xs xl:grid-cols-3">
            {[
              { icon: Lock, text: "AES-256-GCM fields" },
              { icon: ShieldCheck, text: "MFA + step-up checks" },
              { icon: Sparkles, text: "User-confirmed AI" },
            ].map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-2 rounded-xl border border-success/20 bg-background/45 px-3 py-2.5 transition-colors hover:border-success/40"
              >
                <Icon className="size-4 shrink-0 text-success" aria-hidden />
                <span className="font-medium text-foreground/90">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Mobile compact trust pill strip */}
        <ul className="flex flex-wrap items-center justify-center gap-2 text-[11px] lg:hidden">
          {["AES-256-GCM", "2FA Ready", "Private Vault"].map((item) => (
            <li
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success/[0.06] px-2.5 py-1 font-medium text-success"
            >
              <ShieldCheck className="size-3" aria-hidden />
              {item}
            </li>
          ))}
        </ul>

        <Link
          href="/"
          className="hidden w-fit items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-success lg:flex"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to home
        </Link>
      </aside>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pt-2 pb-10 sm:px-6 lg:px-10 lg:py-10">
        <div className="lv-emerald-beam w-full max-w-[27rem] animate-page-enter rounded-3xl border border-success/25 bg-card/55 p-1.5 shadow-[0_24px_64px_-24px_rgba(20,211,143,0.32)] backdrop-blur-2xl sm:p-2">
          <div className="clerk-auth-card w-full">{children}</div>
        </div>
      </main>
    </div>
  );
}
