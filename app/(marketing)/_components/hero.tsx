import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, FileLock2, Fingerprint, Lock, Sparkles } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import heroImage from "@/public/images/legacy-hero.webp";

/** Every claim here describes a control that exists in the product today. */
const TRUST = [
  { icon: Lock, label: "AES-256-GCM encrypted secrets" },
  { icon: FileLock2, label: "Private, type-checked document vault" },
  { icon: Fingerprint, label: "Re-verified, audited access" },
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
        className="pointer-events-none absolute -top-44 left-1/2 h-[34rem] w-[min(68rem,120vw)] -translate-x-1/2 animate-orb-drift rounded-full bg-brand-blue/25 blur-[120px]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute top-4 -right-28 h-[26rem] w-[26rem] animate-orb-drift rounded-full bg-brand-purple/22 blur-[110px]"
        style={{ animationDelay: "-4s" }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-36 -left-24 h-[24rem] w-[24rem] animate-orb-drift rounded-full bg-brand-cyan/18 blur-[115px]"
        style={{ animationDelay: "-7s" }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute right-1/4 -bottom-24 h-[18rem] w-[18rem] rounded-full bg-success/14 blur-[110px]"
        aria-hidden
      />
      <div className="relative mx-auto grid w-full max-w-7xl gap-10 px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-14 lg:py-24">
        <div className="flex flex-col gap-6">
          <span
            className="glass-shine inline-flex w-fit hero-fade items-center gap-2 rounded-full border-brand-purple/35 px-3.5 py-1.5 text-xs font-medium shadow-[inset_0_1px_0_0_var(--glass-specular),0_0_28px_-8px_var(--brand-purple)] liquid-pill"
            style={fadeDelay()}
          >
            <Sparkles className="size-3.5 text-brand-purple" aria-hidden />
            AI-assisted digital legacy planning
          </span>
          <h1 className="text-[2.5rem] leading-[1.04] font-semibold tracking-[-0.035em] sm:text-[3.25rem] lg:text-[3.9rem] xl:text-[4.25rem]">
            Secure your legacy.{" "}
            <span className="mt-1 block animate-gradient-drift text-gradient-brand">
              Pass it on with care.
            </span>
          </h1>
          <p
            className="max-w-xl hero-fade text-lg leading-8 text-muted-foreground"
            style={fadeDelay()}
          >
            One private vault for your will, documents, assets and final wishes — organized with AI
            assistance, protected by encryption, and released only to the people you choose, when
            the conditions you set are met.
          </p>
          <div className="flex hero-fade flex-col gap-3 sm:flex-row" style={fadeDelay()}>
            <Link
              href="/sign-up"
              className={cn(
                buttonVariants({ size: "lg" }),
                "group glass-shine h-12 rounded-full bg-gradient-brand px-6 text-base",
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
                "group h-12 rounded-full px-6 text-base liquid-pill",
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
                className="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm text-muted-foreground liquid-pill"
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
            Informational guidance only — LegacyVault AI does not provide legal advice or guarantee
            the legal validity of generated documents.
          </p>
        </div>

        <figure className="relative mx-auto w-full max-w-md hero-visual sm:max-w-lg lg:max-w-none">
          <div
            className="pointer-events-none absolute -inset-8 animate-orb-drift rounded-[3rem] bg-[radial-gradient(58%_58%_at_35%_30%,color-mix(in_oklch,var(--brand-blue)_32%,transparent),color-mix(in_oklch,var(--brand-purple)_16%,transparent)_55%,transparent_80%)] blur-2xl"
            aria-hidden
          />
          <div className="glass-highlight relative rounded-[2.1rem] p-2.5 shadow-elevated glass">
            <div className="glass-shine relative z-10 overflow-hidden rounded-[1.5rem] border border-glass-border/80 shadow-[0_12px_28px_-14px_oklch(0_0_0/0.55)]">
              <Image
                src={heroImage}
                alt="Illustration: a signed legacy plan with a green verified seal, a family photograph and a brass key resting on a navy portfolio."
                loading="eager"
                fetchPriority="high"
                placeholder="blur"
                sizes="(min-width: 1024px) 30rem, (min-width: 640px) 32rem, calc(100vw - 2rem)"
                className="h-auto w-full"
              />
            </div>
            <div className="relative z-10 mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-full px-4 py-2 text-xs liquid-pill">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Lock className="size-3.5 text-success" aria-hidden />
                AES-256-GCM encrypted vault
              </span>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Fingerprint className="size-3.5 text-primary" aria-hidden />
                2FA step-up verified
              </span>
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}
