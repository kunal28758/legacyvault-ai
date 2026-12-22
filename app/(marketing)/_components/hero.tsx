import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, FileLock2, Fingerprint, Lock } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import heroImage from "@/public/images/legacy-hero.webp";

/** Every claim here describes a control that exists in the product today. */
const TRUST = [
  { icon: Lock, label: "AES-256-GCM encrypted fields" },
  { icon: FileLock2, label: "Private document vault" },
  { icon: Fingerprint, label: "Re-verified, audited access" },
];

/**
 * Landing hero: archival split composition on a calm ink-slate canvas.
 * Pure server component — paints immediately with zero client JS and zero
 * decorative glows or gradients.
 */
export function Hero() {
  return (
    <section className="relative bg-background">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pt-10 pb-16 sm:px-6 sm:pt-14 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-16 lg:py-20">
        <div className="flex flex-col gap-6">
          <h1 className="text-[2.25rem] leading-[1.06] font-medium tracking-[-0.03em] text-foreground sm:text-[3.25rem] lg:text-[3.75rem]">
            Secure your legacy.
            <span className="mt-1 block text-muted-foreground">Pass it on with care.</span>
          </h1>
          <p className="max-w-lg text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            One private vault for your will, documents, assets and final wishes — organized with AI
            assistance, encrypted at rest, and released only to the people you choose when your
            conditions are met.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/sign-up" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}>
              Start your legacy plan
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              href="#how-it-works"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-11 px-5")}
            >
              See how it works
              <ArrowDown className="size-4" aria-hidden />
            </Link>
          </div>
          <ul
            className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-5 text-xs text-muted-foreground"
            aria-label="Security"
          >
            {TRUST.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-1.5">
                <Icon className="size-3.5 text-success" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
          <p className="max-w-lg text-xs leading-5 text-muted-foreground">
            Informational guidance only — LegacyVault AI does not provide legal advice or guarantee
            the legal validity of generated documents.
          </p>
        </div>

        <figure className="mx-auto w-full max-w-md lg:max-w-none">
          <div className="overflow-hidden rounded-2xl border border-border bg-[#0c1118]">
            <Image
              src={heroImage}
              alt="Signed legacy plan with a green verification seal, a family photograph and a brass key resting on a dark navy portfolio."
              loading="eager"
              fetchPriority="high"
              placeholder="blur"
              sizes="(min-width: 1024px) 30rem, (min-width: 640px) 28rem, calc(100vw - 2rem)"
              className="block h-auto w-full"
            />
          </div>
        </figure>
      </div>
    </section>
  );
}
