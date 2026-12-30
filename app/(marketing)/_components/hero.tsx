import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, FileLock2, Fingerprint, Lock, Sparkles } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Tilt3DCard } from "@/components/shared/tilt-3d-card";
import { cn } from "@/lib/utils";
import heroImage from "@/public/images/legacy-hero.webp";

/** Every claim here describes a control that exists in the product today. */
const TRUST = [
  { icon: Lock, label: "AES-256-GCM encrypted" },
  { icon: FileLock2, label: "Private document vault" },
  { icon: Fingerprint, label: "Audited access" },
];

/**
 * Landing hero. A server component: the copy and a static, optimised image
 * (public/images/legacy-hero.webp, an original illustration) paint without
 * any client JavaScript. The headline and image are visible from the first
 * frame — only the supporting lines fade in, and `prefers-reduced-motion`
 * turns that off (styles/animations.css).
 *
 * The backdrop is three faint washes in the same hues as the page gradient
 * (blue = trust, violet = the AI assist, green = protection) so the section
 * reads as depth rather than a flat panel.
 */
export function Hero() {
  let fadeIndex = 0;
  const fadeDelay = () => ({ animationDelay: `${0.1 + 0.08 * fadeIndex++}s` });

  return (
    <section className="relative isolate overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" aria-hidden />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(52% 48% at 50% -8%, color-mix(in oklch, var(--brand-blue) 26%, transparent), transparent 70%)",
            "radial-gradient(36% 40% at 96% 18%, color-mix(in oklch, var(--brand-purple) 22%, transparent), transparent 72%)",
            "radial-gradient(38% 38% at 0% 88%, color-mix(in oklch, var(--brand-cyan) 18%, transparent), transparent 72%)",
            "radial-gradient(32% 30% at 72% 96%, color-mix(in oklch, var(--success) 14%, transparent), transparent 72%)",
          ].join(", "),
        }}
      />
      <div className="relative mx-auto grid w-full max-w-7xl gap-8 px-4 pt-10 pb-14 sm:px-6 sm:pt-16 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-12 lg:py-20">
        <div className="flex flex-col gap-6 hero-copy-scroll">
          <span
            className="glass-shine inline-flex w-fit hero-fade items-center gap-2 rounded-md border-brand-purple/20 px-3 py-1.5 text-xs font-medium liquid-pill"
            style={fadeDelay()}
          >
            <Sparkles className="size-3.5 text-brand-purple" aria-hidden />
            AI-assisted digital legacy planning
          </span>
          <h1 className="text-[2.1rem] leading-[1.06] font-semibold tracking-[-0.035em] sm:text-[3.1rem] lg:text-[3.75rem] xl:text-[4.1rem]">
            Secure your legacy.{" "}
            <span className="mt-1 block animate-gradient-drift text-gradient-brand">
              Pass it on with care.
            </span>
          </h1>
          <p
            className="max-w-xl hero-fade text-lg leading-8 text-muted-foreground"
            style={fadeDelay()}
          >
            One private vault for your will, assets, and documents — encrypted and shared only on
            your terms.
          </p>
          <div className="flex hero-fade flex-col gap-3 sm:flex-row" style={fadeDelay()}>
            <Link
              href="/sign-up"
              className={cn(
                buttonVariants({ size: "lg" }),
                "group glass-shine h-12 rounded-lg bg-gradient-brand px-6 text-base",
              )}
            >
              Start your legacy plan
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                aria-hidden
              />
            </Link>
            <Link
              href="#how-it-works"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "group h-12 rounded-lg px-6 text-base liquid-pill",
              )}
            >
              See how it works
              <ArrowDown
                className="size-4 transition-transform group-hover:translate-y-0.5 motion-reduce:transform-none"
                aria-hidden
              />
            </Link>
          </div>
          <ul
            className="flex hero-fade flex-wrap gap-2 pt-1"
            style={fadeDelay()}
            aria-label="Security"
          >
            {TRUST.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground liquid-pill"
              >
                <Icon className="size-3.5 text-success" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
          <p
            className="flex hero-fade items-start gap-2 text-xs leading-5 text-muted-foreground"
            style={fadeDelay()}
          >
            <FileLock2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Informational only — not legal advice.
          </p>
        </div>

        <figure className="relative mx-auto w-full max-w-full hero-3d-scroll hero-visual sm:max-w-[30rem] lg:max-w-[38rem]">
          <div
            className="pointer-events-none absolute -inset-6 rounded-2xl"
            style={{
              background:
                "radial-gradient(62% 58% at 45% 38%, color-mix(in oklch, var(--brand-blue) 32%, transparent), color-mix(in oklch, var(--warning) 16%, transparent) 58%, transparent 82%)",
            }}
            aria-hidden
          />
          <div className="lv-emerald-beam rounded-xl">
            <Tilt3DCard maxTilt={5} className="rounded-xl">
              <div className="glass-highlight relative animate-subtle-float rounded-xl border border-white/20 bg-card/45 p-1.5 shadow-[0_18px_50px_-18px_rgba(20,211,143,0.38)]">
                <div className="glass-shine relative z-10 overflow-hidden rounded-lg border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                  <Image
                    src={heroImage}
                    alt="Smiling multi-generational family gathered under a sunset arch with distant sunrise mountains beside a framed family photo, potted plant, laptop showing document, photo, video, cloud, and folder icons, golden padlock shield, open navy-and-gold vault safe filled with binders, signed legacy folio with wax seal and pen, and an hourglass."
                    loading="eager"
                    fetchPriority="high"
                    placeholder="blur"
                    quality={75}
                    sizes="(min-width: 1024px) 608px, (min-width: 640px) 480px, calc(100vw - 2rem)"
                    className="h-auto w-full"
                  />
                </div>
                <div className="relative z-10 mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-glass-border bg-surface/45 px-3.5 py-2 text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-foreground">
                    <Lock className="size-3.5 text-success" aria-hidden />
                    AES-256-GCM vault
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Fingerprint className="size-3.5 text-primary" aria-hidden />
                    5-layer defense · 2FA
                  </span>
                </div>
              </div>
            </Tilt3DCard>
          </div>
        </figure>
      </div>
    </section>
  );
}
