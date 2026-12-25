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
            "radial-gradient(50% 44% at 14% 12%, color-mix(in oklch, var(--success) 10%, transparent), transparent 72%), radial-gradient(46% 42% at 88% 86%, color-mix(in oklch, var(--brand-blue) 16%, transparent), transparent 72%)",
        }}
      />

      <aside className="relative z-10 flex flex-col justify-between gap-5 px-4 pt-5 pb-3 sm:px-6 sm:pt-7 lg:w-[44%] lg:gap-6 lg:p-8 xl:w-[42%] xl:p-10">
        <div className="flex items-center justify-between gap-3">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-glass-border bg-surface/40 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/35 hover:text-foreground lg:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back
          </Link>
        </div>

        {/* Desktop compact 3D Vault glass showcase panel */}
        <div className="my-auto hidden w-full max-w-[26rem] flex-col gap-4 self-center rounded-2xl border border-glass-border bg-card/50 p-5 backdrop-blur-xl lg:flex xl:p-6">
          <div className="space-y-2.5">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-success/25 bg-success/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-success">
              <span className="relative flex size-1.5" aria-hidden>
                <span className="absolute inline-flex size-full animate-status-halo rounded-full bg-success" />
                <span className="relative inline-flex size-1.5 rounded-full bg-success" />
              </span>
              Encrypted Vault Gateway
            </span>
            <h2 className="font-heading text-2xl leading-[1.12] font-semibold tracking-tight xl:text-[1.75rem]">
              Secure your legacy.{" "}
              <span className="animate-gradient-drift text-gradient-brand">
                Built for generations.
              </span>
            </h2>
            <p className="text-[13px] leading-5 text-muted-foreground">
              Private workspace for your will, assets, and documents — protected with multi-layer
              encryption and step-up checks.
            </p>
          </div>

          <Tilt3DCard maxTilt={6} className="rounded-xl">
            <AuthVault3D />
          </Tilt3DCard>

          <ul className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-glass-border pt-3 text-[11px] text-muted-foreground">
            {[
              { icon: Lock, text: "AES-256-GCM" },
              { icon: ShieldCheck, text: "MFA + step-up" },
              { icon: Sparkles, text: "User-confirmed AI" },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-1.5">
                <Icon className="size-3.5 shrink-0 text-primary" aria-hidden />
                <span className="font-medium text-foreground/85">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Mobile compact trust pill strip */}
        <ul className="flex flex-wrap items-center justify-center gap-2 text-[11px] lg:hidden">
          {["AES-256-GCM", "2FA Ready", "Private Vault"].map((item) => (
            <li
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full border border-glass-border bg-surface/40 px-2.5 py-1 font-medium text-foreground/85"
            >
              <ShieldCheck className="size-3 text-success" aria-hidden />
              {item}
            </li>
          ))}
        </ul>

        <Link
          href="/"
          className="hidden w-fit items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground lg:flex"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to home
        </Link>
      </aside>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pt-2 pb-10 sm:px-6 lg:px-8 lg:py-8">
        <div className="lv-emerald-beam w-full max-w-[27rem] animate-page-enter rounded-3xl border border-glass-border bg-card/55 p-1.5 shadow-[0_20px_54px_-24px_rgba(14,165,255,0.2)] backdrop-blur-2xl sm:p-2">
          <div className="clerk-auth-card w-full">{children}</div>
        </div>
      </main>
    </div>
  );
}
