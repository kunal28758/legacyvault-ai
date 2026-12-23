import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck, Sparkles } from "lucide-react";

import { BrandLogo } from "@/components/shared/brand-logo";

/** Shared auth page layout (task T045): brand panel + centered glass card. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-gradient-surface lg:flex-row">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(50% 45% at 10% 10%, color-mix(in oklch, var(--brand-blue) 22%, transparent), transparent 72%), radial-gradient(45% 40% at 95% 90%, color-mix(in oklch, var(--brand-blue-strong) 20%, transparent), transparent 72%)",
        }}
      />

      <aside className="relative z-10 flex flex-col justify-between gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:w-[44%] lg:gap-10 lg:px-14 lg:py-12">
        <div className="flex items-center justify-between gap-3">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:text-foreground lg:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back
          </Link>
        </div>
        <div className="hidden space-y-8 lg:block">
          <div className="space-y-4">
            <h2 className="font-heading text-4xl leading-[1.1] font-semibold tracking-tight">
              Secure your legacy. <span className="text-gradient-brand">Built for tomorrow.</span>
            </h2>
            <p className="max-w-md text-muted-foreground">
              One encrypted vault for your will, assets, and final wishes.
            </p>
          </div>
          <ul className="space-y-3 text-sm">
            {[
              { icon: Lock, text: "AES-256-GCM encrypted fields" },
              {
                icon: ShieldCheck,
                text: "MFA and step-up verification",
              },
              {
                icon: Sparkles,
                text: "AI never saves without you",
              },
            ].map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-start gap-3 rounded-xl border border-glass-border bg-background/40 px-4 py-3"
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <Link
          href="/"
          className="hidden items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground lg:flex"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to home
        </Link>
      </aside>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-12 lg:px-10">
        <div className="clerk-auth-card w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
