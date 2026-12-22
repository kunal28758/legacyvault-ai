import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckCircle2,
  CircleX,
  Coins,
  Crown,
  FileLock2,
  FileUp,
  Fingerprint,
  HeartHandshake,
  KeyRound,
  Lock,
  ScrollText,
  Server,
  ShieldCheck,
  Siren,
  TimerReset,
  Users,
  Video,
} from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FaqList, type FaqItem } from "./faq-list";

/* ── Trust strip ───────────────────────────────────────────────────────────── */

/** Verifiable product facts only — no invented numbers and no customer claims. */
const metrics = [
  { value: "7", suffix: "", label: "Guided steps in the legacy plan" },
  { value: "256", suffix: "-bit", label: "AES-GCM field encryption" },
  { value: "5", suffix: "", label: "Independent layers of defense" },
  { value: "0", suffix: "", label: "Accounts your beneficiaries need" },
];

const securityPrinciples = [
  { icon: Lock, label: "AES-256-GCM field encryption" },
  { icon: Fingerprint, label: "Step-up re-verification" },
  { icon: Server, label: "Private storage, signed URLs" },
  { icon: ShieldCheck, label: "Append-only audit trail" },
  { icon: KeyRound, label: "Scoped, expiring access links" },
];

export function TrustStrip() {
  return (
    <section
      aria-label="Product facts and security principles"
      className="border-y border-border bg-surface/50"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-2 gap-y-8 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-border">
          {metrics.map(({ value, suffix, label }, index) => (
            <div
              key={label}
              className={cn(
                "sm:px-6",
                index === 0 && "sm:pl-0",
                index === metrics.length - 1 && "sm:pr-0",
              )}
            >
              <p className="font-heading text-3xl leading-none font-medium tracking-tight tabular-nums sm:text-4xl">
                {value}
                {suffix && <span className="text-lg text-muted-foreground">{suffix}</span>}
              </p>
              <p className="mt-2 text-sm leading-5 text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
        <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2.5 border-t border-border pt-6 text-xs text-muted-foreground sm:justify-center sm:text-sm">
          {securityPrinciples.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2">
              <Icon className="size-4 text-success" aria-hidden />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ── Problem → solution ────────────────────────────────────────────────────── */

const friction = [
  "Passwords, deeds and policy numbers live across notes, inboxes and memory.",
  "Nobody is quite sure which documents exist or where the originals are kept.",
  "Access depends on someone finding the right file at the worst possible moment.",
  "Sharing a sensitive detail means trusting an inbox or a group chat.",
];

const resolution = [
  "One encrypted vault for documents, assets, credentials and final wishes.",
  "A guided plan that shows exactly what is complete and what is still missing.",
  "Time-limited, revocable links — your beneficiaries never need an account.",
  "Every share, view and release is logged, scoped to one person and reversible.",
];

export function ProblemSolution() {
  return (
    <section
      id="why"
      aria-label="Why a plan matters"
      className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6"
    >
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-muted-foreground">Why it matters</p>
        <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
          Most legacies are not lost in court — they are lost in a drawer
        </h2>
        <p className="mt-3 text-base leading-7 text-muted-foreground">
          A will nobody can find, an account nobody knows exists, a password only you knew.
          LegacyVault turns scattered details into one organized, protected record.
        </p>
      </div>
      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="icon-tile size-9 text-muted-foreground">
              <CircleX className="size-4" aria-hidden />
            </span>
            <h3 className="text-base font-medium">Without a plan</h3>
          </div>
          <ul className="mt-6 space-y-3.5 text-sm leading-6 text-muted-foreground">
            {friction.map((item) => (
              <li key={item} className="flex gap-3">
                <span
                  className="mt-2.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/45"
                  aria-hidden
                />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="icon-tile size-9 text-primary">
              <ShieldCheck className="size-4" aria-hidden />
            </span>
            <h3 className="text-base font-medium">With LegacyVault</h3>
          </div>
          <ul className="mt-6 space-y-3.5 text-sm leading-6">
            {resolution.map((item) => (
              <li key={item} className="flex gap-3">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span className="text-foreground/90">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ── Capabilities ──────────────────────────────────────────────────────────── */

const capabilities = [
  {
    icon: ScrollText,
    title: "Digital will & legacy plan",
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
    title: "Secure document vault",
    description:
      "Direct-to-private-storage uploads, size and file-type checks before acceptance, folders and version history.",
  },
  {
    icon: TimerReset,
    title: "Dead Man’s Switch",
    description:
      "Scheduled check-ins, staged escalation and a recovery path at every step before a scoped release happens.",
  },
  {
    icon: Siren,
    title: "Emergency access",
    description:
      "Designated contacts verify by one-time code; you approve, deny or set a timeout rule. Access is time-limited.",
  },
  {
    icon: Video,
    title: "Video legacy",
    description:
      "Personal messages delivered on the condition you choose — immediately, on release, or in an emergency.",
  },
  {
    icon: Bot,
    ai: true,
    title: "AI assistance, clearly labeled",
    description:
      "Organize, review and draft with an assistant that flags uncertainty and never saves anything without you.",
  },
];

export function Capabilities() {
  return (
    <section id="capabilities" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-muted-foreground">Key capabilities</p>
        <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
          Everything a legacy needs, behind one secure door
        </h2>
        <p className="mt-3 text-base leading-7 text-muted-foreground">
          Every module follows the same rules: server-side authorization, encryption at rest,
          explicit confirmation for anything authoritative, and a complete audit trail.
        </p>
      </div>
      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {capabilities.map(({ icon: Icon, title, description, ...rest }) => (
          <div key={title} className="flex flex-col gap-3 bg-card p-6">
            <span
              className={cn(
                "icon-tile size-9",
                "ai" in rest ? "text-brand-purple" : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <h3 className="text-[15px] font-medium text-foreground">{title}</h3>
            <p className="text-sm leading-6 text-muted-foreground">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── Document lifecycle ────────────────────────────────────────────────────── */

const flowSteps = [
  {
    icon: FileUp,
    title: "Upload",
    detail: "File type and size are checked before anything is accepted into private storage.",
  },
  {
    icon: Lock,
    title: "Encrypt",
    detail: "Sensitive fields are sealed with AES-256-GCM before storage.",
  },
  {
    icon: Users,
    title: "Assign",
    detail: "Attach items to specific people with allocation rules enforced on the server.",
  },
  {
    icon: Fingerprint,
    title: "Verify",
    detail: "Every release asks for step-up re-verification before anything opens.",
  },
  {
    icon: KeyRound,
    title: "Release",
    detail: "A scoped, expiring link reaches one person and joins your audit trail.",
  },
];

export function DocumentFlow() {
  return (
    <section id="flow" className="scroll-mt-24 border-y border-border bg-surface/50 py-20">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-muted-foreground">Document lifecycle</p>
          <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
            Follow one document from upload to release
          </h2>
          <p className="mt-3 text-base leading-7 text-muted-foreground">
            Every file travels the same guarded path. Nothing is shared until you decide, and each
            step leaves a record you can read back.
          </p>
        </div>
        <div className="relative mt-12">
          <div
            aria-hidden
            className="pointer-events-none absolute top-5 right-[8%] left-[8%] hidden h-px bg-border lg:block"
          />
          <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5 lg:gap-6">
            {flowSteps.map(({ icon: Icon, title, detail }, index) => (
              <li key={title} className="relative flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="relative z-10 inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-medium">{title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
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
    <section id="how-it-works" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6">
      <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
        <div className="lg:sticky lg:top-24">
          <p className="text-xs font-medium text-muted-foreground">How it works</p>
          <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
            Five steps from scattered information to a protected legacy
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Work at your own pace. Every change stays a draft until you confirm it, and nothing is
            shared without your authorization.
          </p>
        </div>
        <ol className="divide-y divide-border border-y border-border">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4 py-5 sm:gap-6">
              <span className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="space-y-1">
                <h3 className="text-[15px] font-medium">{step.title}</h3>
                <p className="text-sm leading-6 text-muted-foreground">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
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
    detail: "Append-only log of who did what, when, to which resource and the outcome.",
  },
];

export function SecurityLayers() {
  return (
    <section id="security" className="scroll-mt-24 border-y border-border bg-surface/50 py-20">
      <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Security &amp; trust</p>
          <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
            Defense in depth — no single control is the only barrier
          </h2>
          <p className="mt-3 text-base leading-7 text-muted-foreground">
            Security and privacy come first in every trade-off. Your legacy data is never exposed to
            another user, sensitive values are encrypted before they are stored, and nothing
            authoritative changes without your explicit confirmation.
          </p>
          <ul className="mt-8 divide-y divide-border border-y border-border">
            {layers.map((layer, index) => (
              <li key={layer.title} className="flex gap-4 py-3.5">
                <span className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <p className="text-sm font-medium">{layer.title}</p>
                  <p className="text-sm leading-6 text-muted-foreground">{layer.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="mx-auto aspect-square w-full max-w-sm">
          <svg
            viewBox="0 0 400 400"
            className="size-full"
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
                  stroke={index === 4 ? "var(--success)" : "var(--border)"}
                  strokeOpacity={index === 4 ? 0.9 : 1}
                  strokeWidth={index === 4 ? 1.5 : 1}
                  strokeDasharray={index % 2 === 0 ? "4 6" : undefined}
                />
                <text
                  x="200"
                  y={200 - r + 14}
                  textAnchor="middle"
                  fontSize="11"
                  fill="var(--muted-foreground)"
                  className="font-mono"
                >
                  {layers[index].title}
                </text>
              </g>
            ))}
            <circle
              cx="200"
              cy="200"
              r="32"
              fill="var(--card)"
              stroke="var(--success)"
              strokeWidth="1.5"
            />
            <g transform="translate(184 184)">
              <path
                d="M16 3 6 7v7c0 5.5 4.3 10.6 10 12 5.7-1.4 10-6.5 10-12V7l-10-4Z"
                fill="none"
                stroke="var(--foreground)"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path
                d="m12 16 3 3 5-6"
                fill="none"
                stroke="var(--success)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}

/* ── Access & roles ────────────────────────────────────────────────────────── */

const roles = [
  {
    icon: Crown,
    name: "You (the owner)",
    scope: "Full control of your vault",
    points: [
      "Create, edit and finalize your plan",
      "See every asset, document and audit entry",
      "Approve, deny or revoke any release",
    ],
  },
  {
    icon: Users,
    name: "Beneficiaries",
    scope: "Only the items you assign",
    points: [
      "Open assigned items through a scoped link",
      "No account or password required",
      "Access is time-limited and revocable",
    ],
  },
  {
    icon: Siren,
    name: "Emergency contacts",
    scope: "Access only on request",
    points: [
      "Verify identity with a one-time code",
      "Request time-boxed access — you decide",
      "Expires automatically under your rule",
    ],
  },
  {
    icon: Briefcase,
    name: "Advisors",
    scope: "Review and comment only",
    points: [
      "See only what you share to their portal",
      "Review and comment in a separate workspace",
      "No access to anything else in your vault",
    ],
  },
];

export function AccessRoles() {
  return (
    <section id="roles" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-muted-foreground">Access &amp; roles</p>
        <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
          Who sees what — and nothing more
        </h2>
        <p className="mt-3 text-base leading-7 text-muted-foreground">
          There is no “anyone with the link” mode. Every view is scoped to one person, one item and
          a window of time — and it can be revoked until the moment it is truly needed.
        </p>
      </div>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map(({ icon: Icon, name, scope, points }) => (
          <div
            key={name}
            className="flex h-full flex-col gap-4 rounded-xl border border-border bg-card p-5"
          >
            <span className="icon-tile size-9 text-muted-foreground">
              <Icon className="size-4" aria-hidden />
            </span>
            <div>
              <h3 className="text-[15px] font-medium">{name}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{scope}</p>
            </div>
            <ul className="mt-auto space-y-2 text-sm leading-5 text-muted-foreground">
              {points.map((point) => (
                <li key={point} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── Plans ─────────────────────────────────────────────────────────────────── */

const planParts = [
  {
    icon: ScrollText,
    name: "Organize",
    summary: "Capture everything in one guided record",
    items: [
      "Seven-step legacy plan with auto-save",
      "Encrypted document vault with version history",
      "Financial, physical and digital asset records",
    ],
  },
  {
    icon: TimerReset,
    name: "Protect",
    summary: "Decide who gets in, and when",
    items: [
      "Dead Man’s Switch with staged escalation",
      "Emergency access for trusted contacts",
      "Scoped, expiring links — no accounts needed",
    ],
  },
  {
    icon: HeartHandshake,
    name: "Pass on",
    summary: "Hand it over calmly and completely",
    items: [
      "Beneficiary allocations enforced server-side",
      "Video legacy messages",
      "Append-only audit trail of every action",
    ],
  },
];

export function Plans() {
  return (
    <section id="plans" className="scroll-mt-24 border-y border-border bg-surface/50 py-20">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-muted-foreground">Plans</p>
          <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
            Everything, in one account
          </h2>
          <p className="mt-3 text-base leading-7 text-muted-foreground">
            LegacyVault AI is not sold in slices. A single account covers the whole journey — from
            recording your first asset to releasing it to the right person.
          </p>
        </div>
        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          {planParts.map(({ icon: Icon, name, summary, items }) => (
            <div
              key={name}
              className="flex h-full flex-col gap-4 rounded-xl border border-border bg-card p-6"
            >
              <span className="icon-tile size-9 text-muted-foreground">
                <Icon className="size-4" aria-hidden />
              </span>
              <div>
                <h3 className="text-base font-medium">{name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{summary}</p>
              </div>
              <ul className="mt-auto space-y-2.5 text-sm leading-6">
                {items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <span className="text-foreground/90">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-card px-6 py-5 sm:flex-row sm:items-center">
          <p className="text-sm text-muted-foreground">
            One account, no tiers — every capability above ships with LegacyVault AI.
          </p>
          <Link
            href="/sign-up"
            className={cn(buttonVariants({ size: "lg" }), "h-11 shrink-0 px-5")}
          >
            Create your legacy plan
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── CTA ───────────────────────────────────────────────────────────────────── */

export function CtaSection() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
      <div className="rounded-2xl border border-border bg-card p-8 sm:p-12">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <h2 className="text-2xl font-medium tracking-tight sm:text-3xl">
              Start your legacy plan today
            </h2>
            <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">
              Start with the essentials and finish at your own pace. Drafts save automatically, and
              nothing is final until you confirm it.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/sign-up" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}>
                Create your legacy plan
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/sign-in"
                className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-11 px-5")}
              >
                Sign in
              </Link>
            </div>
          </div>
          <ul className="space-y-3 text-sm text-muted-foreground">
            {[
              "Beneficiaries never need an account",
              "Re-verification before every sensitive action",
              "Export your data or delete your account at any time",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span className="text-foreground/90">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ── FAQ ───────────────────────────────────────────────────────────────────── */

const faqs: FaqItem[] = [
  {
    id: "faq-privacy",
    question: "Who can see what I store?",
    answer:
      "Only you. Files sit in private storage and are served through short-lived signed links after your access is checked; sensitive fields such as account numbers are encrypted before they are stored. A beneficiary sees only what you shared with them, through a scoped, expiring link.",
  },
  {
    id: "faq-accounts",
    question: "Do my beneficiaries need an account?",
    answer:
      "No. They receive a time-limited, revocable access link by email when you share something or when your release conditions are met.",
  },
  {
    id: "faq-dms",
    question: "What happens if I stop checking in?",
    answer:
      "If you turn on the Dead Man’s Switch, missed check-ins lead to reminders, a grace period and escalation to your trusted contacts before anything is released — and you can recover at every stage with re-verification.",
  },
  {
    id: "faq-ai",
    question: "Does the AI change my plan on its own?",
    answer:
      "No. AI suggestions are labeled as such and nothing it drafts is saved to your plan, assets or beneficiaries until you review and confirm it.",
  },
  {
    id: "faq-deletion",
    question: "Can I delete my account?",
    answer:
      "Yes, in Settings. Schedule deletion with a 30-day grace period you can cancel, or delete everything permanently straight away. You can export your data first.",
  },
  {
    id: "faq-legal",
    question: "Is this legal advice?",
    answer:
      "No. LegacyVault AI helps you organize and protect information. It is not a law firm and does not guarantee the legal validity of any document.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto w-full max-w-3xl scroll-mt-24 px-4 py-20 sm:px-6">
      <div className="mb-8">
        <p className="text-xs font-medium text-muted-foreground">Questions</p>
        <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
          Frequently asked questions
        </h2>
      </div>
      <FaqList items={faqs} />
    </section>
  );
}
