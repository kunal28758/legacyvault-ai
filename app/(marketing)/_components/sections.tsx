import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Coins,
  FileLock2,
  Fingerprint,
  HeartHandshake,
  KeyRound,
  Lock,
  ScrollText,
  Server,
  ShieldCheck,
  Siren,
  Sparkles,
  TimerReset,
  Users,
  Video,
} from "lucide-react";

import { Reveal } from "@/components/shared/page-transition";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/* ── Trust strip ───────────────────────────────────────────────────────────── */

export function TrustStrip() {
  const items = [
    { icon: Lock, label: "AES-256-GCM field encryption" },
    { icon: Fingerprint, label: "Step-up re-verification" },
    { icon: Server, label: "Private storage · signed URLs" },
    { icon: ShieldCheck, label: "Append-only audit trail" },
    { icon: KeyRound, label: "Scoped, expiring access links" },
  ];
  return (
    <section
      aria-label="Security principles"
      className="border-y border-glass-border bg-surface/40"
    >
      <ul className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-6 py-5 text-sm text-muted-foreground">
        {items.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-2">
            <Icon className="size-4 text-success" aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Capabilities ──────────────────────────────────────────────────────────── */

const capabilities = [
  {
    icon: ScrollText,
    title: "Digital Will & Legacy Plan",
    description:
      "A seven-step guided plan that auto-saves, stays a draft until you confirm it, and keeps every finalized version.",
  },
  {
    icon: Users,
    title: "Beneficiaries & allocations",
    description:
      "Assign assets and documents per person with allocation limits enforced server-side. Recipients need no account.",
  },
  {
    icon: Coins,
    title: "Financial, physical & digital assets",
    description:
      "Bank accounts, property, wallets, domains and subscriptions — with account numbers and credentials encrypted.",
  },
  {
    icon: FileLock2,
    title: "Secure Document Vault",
    description:
      "Direct-to-private-storage uploads, size and file-type checks before anything is accepted, folders and version history.",
  },
  {
    icon: TimerReset,
    title: "Dead Man’s Switch",
    description:
      "Scheduled check-ins, staged escalation and a recovery path at every step before a scoped release happens.",
  },
  {
    icon: Siren,
    title: "Emergency Access",
    description:
      "Designated contacts verify by one-time code; you approve, deny or set a timeout rule. Access is time-limited.",
  },
  {
    icon: Video,
    title: "Video Legacy",
    description:
      "Personal messages delivered on the condition you choose — immediately, on release, or in an emergency.",
  },
  {
    icon: Sparkles,
    ai: true,
    title: "AI assistance, clearly labelled",
    description:
      "Organize, review and draft with an assistant that flags uncertainty and never saves anything without you.",
  },
];

export function Capabilities() {
  return (
    <section id="capabilities" className="mx-auto w-full max-w-6xl scroll-mt-24 px-6 py-20">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
          Key capabilities
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Everything a legacy needs, behind one secure door
        </h2>
        <p className="mt-4 text-muted-foreground">
          Every module is built on the same rules: server-side authorization, encryption at rest,
          explicit confirmation for anything authoritative, and a complete audit trail.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {capabilities.map(({ icon: Icon, title, description, ...rest }, index) => {
          const flagship = index < 2;
          return (
            <Reveal
              key={title}
              delay={index * 0.05}
              className={flagship ? "lg:col-span-3" : "lg:col-span-2"}
            >
              <Card
                className={cn(
                  "group glass-highlight h-full surface-interactive glass",
                  flagship && "border-primary/20 bg-card/85",
                  "ai" in rest && "border-gradient-ai",
                )}
              >
                <CardHeader className="gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "icon-tile size-11 rounded-xl transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105",
                        "ai" in rest ? "text-brand-purple" : "text-primary",
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="font-mono text-[11px] font-medium tracking-wider text-muted-foreground/80">
                      0{index + 1}
                    </span>
                  </div>
                  <CardTitle className="text-base">{title}</CardTitle>
                  <CardDescription className="leading-6">{description}</CardDescription>
                </CardHeader>
              </Card>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* ── How it works ──────────────────────────────────────────────────────────── */

const steps = [
  {
    icon: Lock,
    title: "Secure your information",
    description:
      "Upload documents to private storage and record assets. Sensitive fields are encrypted before they are stored.",
  },
  {
    icon: ScrollText,
    title: "Organize your legacy",
    description:
      "Walk through the seven-step plan with auto-save. Review completeness and finalize on your terms.",
  },
  {
    icon: Users,
    title: "Assign beneficiaries",
    description:
      "Choose who receives what. Documents shared with a beneficiary reach them only through scoped links.",
  },
  {
    icon: ShieldCheck,
    title: "Protect access",
    description:
      "Enable the Dead Man’s Switch and emergency access, with re-verification for every sensitive action.",
  },
  {
    icon: HeartHandshake,
    title: "Leave your legacy safely",
    description:
      "When your conditions are met, time-limited, revocable access links are delivered — and every step is audited.",
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-24 border-y border-glass-border bg-surface/30 py-20 cv-auto"
    >
      <div className="mx-auto w-full max-w-6xl px-6">
        <Reveal className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
            How LegacyVault works
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Five steps from scattered information to a protected legacy
          </h2>
        </Reveal>
        <Reveal>
          <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="group relative flex h-full flex-col gap-4 rounded-2xl border border-glass-border bg-background/40 p-5 transition-colors duration-300 hover:border-primary/35"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "icon-tile size-11 rounded-xl",
                      index === steps.length - 1 ? "text-success" : "text-primary",
                    )}
                  >
                    <step.icon className="size-5" aria-hidden />
                  </span>
                  <span className="font-heading text-3xl font-semibold text-foreground/10 tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Security layers ───────────────────────────────────────────────────────── */

const layers = [
  {
    title: "Identity",
    detail: "Clerk sign-in, MFA and step-up re-verification for sensitive operations.",
  },
  {
    title: "Authorization",
    detail: "Ownership and role checks in the service layer on every request.",
  },
  {
    title: "Database",
    detail: "Row-level security, column allow-lists and guarded functions as a second barrier.",
  },
  {
    title: "Encryption",
    detail: "AES-256-GCM for sensitive fields; provider encryption for files and disks.",
  },
  {
    title: "Audit",
    detail: "Append-only log of who did what, when, to which resource — and the outcome.",
  },
];

export function SecurityLayers() {
  return (
    <section
      id="security"
      className="scroll-mt-24 border-y border-glass-border bg-surface/30 py-20 cv-auto"
    >
      <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
        <Reveal>
          <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
            Security & trust
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Defense in depth — no single control is the only barrier
          </h2>
          <p className="mt-4 text-muted-foreground">
            Security and privacy come first in every trade-off. Your legacy data is never exposed to
            another user, sensitive values are encrypted before they are stored, and nothing
            authoritative changes without your explicit confirmation.
          </p>
          <ul className="mt-8 space-y-4">
            {layers.map((layer, index) => (
              <li key={layer.title} className="flex gap-4">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-xs font-semibold text-primary">
                  {index + 1}
                </span>
                <div>
                  <p className="font-medium">{layer.title}</p>
                  <p className="text-sm leading-6 text-muted-foreground">{layer.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.1} className="relative mx-auto aspect-square w-full max-w-md">
          <svg
            viewBox="0 0 400 400"
            className="relative size-full"
            role="img"
            aria-label="Five concentric layers of protection around your legacy data"
          >
            {[180, 150, 120, 90, 60].map((r, index) => (
              <g key={r}>
                <circle
                  cx="200"
                  cy="200"
                  r={r}
                  fill="none"
                  stroke={index === 4 ? "var(--success)" : "var(--brand-blue)"}
                  strokeOpacity={0.3 + index * 0.12}
                  strokeWidth={index === 4 ? 2 : 1.25}
                  strokeDasharray={index % 2 === 0 ? "6 8" : undefined}
                />
                <text
                  x="200"
                  y={200 - r + 14}
                  textAnchor="middle"
                  fontSize="11"
                  fill="var(--muted-foreground)"
                  className="font-medium"
                >
                  {layers[index].title}
                </text>
              </g>
            ))}
            <circle
              cx="200"
              cy="200"
              r="34"
              fill="var(--card)"
              stroke="var(--success)"
              strokeWidth="1.5"
            />
            <g transform="translate(184 184)">
              <path
                d="M16 3 6 7v7c0 5.5 4.3 10.6 10 12 5.7-1.4 10-6.5 10-12V7l-10-4Z"
                fill="none"
                stroke="var(--foreground)"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="m12 16 3 3 5-6"
                fill="none"
                stroke="var(--success)"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </svg>
        </Reveal>
      </div>
    </section>
  );
}

/* ── CTA ───────────────────────────────────────────────────────────────────── */

export function CtaSection() {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-20 cv-auto">
      <Reveal>
        <div className="glass-highlight relative overflow-hidden rounded-3xl p-10 glass-strong sm:p-14">
          <div className="relative grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Start your legacy plan today
              </h2>
              <p className="mt-4 max-w-xl text-muted-foreground">
                Start with the essentials and finish at your own pace. Drafts save automatically,
                and nothing is final until you confirm it.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/sign-up"
                  className={cn(buttonVariants({ size: "lg" }), "h-12 px-6 text-base")}
                >
                  Create Your Legacy Plan
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  href="/sign-in"
                  className={cn(
                    buttonVariants({ size: "lg", variant: "outline" }),
                    "h-12 px-6 text-base",
                  )}
                >
                  Sign in
                </Link>
              </div>
            </div>
            <ul className="space-y-3 text-sm">
              {[
                "Beneficiaries never need an account",
                "Re-verification before every sensitive action",
                "Export your data, or delete your account, at any time",
              ].map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2 rounded-lg border border-glass-border bg-background/40 px-4 py-3"
                >
                  <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ── FAQ ───────────────────────────────────────────────────────────────────── */

const faqs = [
  {
    question: "Who can see what I store?",
    answer:
      "Only you. Files sit in private storage and are served through short-lived signed links after your access is checked; sensitive fields such as account numbers are encrypted before they are stored. A beneficiary sees only what you shared with them, through a scoped, expiring link.",
  },
  {
    question: "Do my beneficiaries need an account?",
    answer:
      "No. They receive a time-limited, revocable access link by email when you share something or when your release conditions are met.",
  },
  {
    question: "What happens if I stop checking in?",
    answer:
      "If you turn on the Dead Man’s Switch, missed check-ins lead to reminders, a grace period and escalation to your trusted contacts before anything is released — and you can recover at every stage with re-verification.",
  },
  {
    question: "Does the AI change my plan on its own?",
    answer:
      "No. AI suggestions are labelled as such and nothing it drafts is saved to your plan, assets or beneficiaries until you review and confirm it.",
  },
  {
    question: "Can I delete my account?",
    answer:
      "Yes, in Settings. Schedule deletion with a 30-day grace period you can cancel, or delete everything permanently straight away. You can export your data first.",
  },
  {
    question: "Is this legal advice?",
    answer:
      "No. LegacyVault AI helps you organize and protect information. It is not a law firm and does not guarantee the legal validity of any document.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto w-full max-w-3xl scroll-mt-24 px-6 py-20 cv-auto">
      <Reveal>
        <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
          Questions
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Frequently asked questions
        </h2>
      </Reveal>
      <div className="mt-10 divide-y divide-border border-y border-border">
        {faqs.map((faq) => (
          <details key={faq.question} className="group py-1">
            <summary className="flex list-none items-center justify-between gap-4 rounded-md py-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {faq.question}
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <p className="pb-5 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
