import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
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

/** Verifiable product facts only — no invented numbers and no customer claims. */
const metrics = [
  { value: "7", suffix: "", label: "guided steps in the legacy plan" },
  { value: "256", suffix: "-bit", label: "AES-GCM field encryption" },
  { value: "5", suffix: "", label: "independent layers of defence" },
  { value: "0", suffix: "", label: "accounts your beneficiaries need" },
];

const securityPrinciples = [
  { icon: Lock, label: "AES-256-GCM field encryption" },
  { icon: Fingerprint, label: "Step-up re-verification" },
  { icon: Server, label: "Private storage · signed URLs" },
  { icon: ShieldCheck, label: "Append-only audit trail" },
  { icon: KeyRound, label: "Scoped, expiring access links" },
];

export function TrustStrip() {
  return (
    <section
      aria-label="Product facts and security principles"
      className="relative border-y border-glass-border bg-surface/60"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-14">
        <div className="grid grid-cols-2 gap-y-8 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-glass-border">
          {metrics.map(({ value, suffix, label }, index) => (
            <div
              key={label}
              className={cn(
                "sm:px-6",
                index === 0 && "sm:pl-0",
                index === metrics.length - 1 && "sm:pr-0",
              )}
            >
              <p className="font-heading text-4xl leading-none font-semibold tracking-tight tabular-nums sm:text-[3rem]">
                {value}
                {suffix && <span className="text-xl text-muted-foreground">{suffix}</span>}
              </p>
              <p className="mt-2.5 text-sm leading-5 text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
        <ul className="mt-10 flex flex-wrap gap-x-7 gap-y-3 border-t border-glass-border pt-8 text-sm text-muted-foreground sm:justify-center">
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

/**
 * The left column is the default state of an unplanned estate; the right column
 * restates product behaviour described elsewhere on this page. No invented
 * statistics and no customer claims.
 */
const friction = [
  "Passwords, deeds and policy numbers live across notes, inboxes and memory.",
  "Nobody is quite sure which documents exist — or where the originals are kept.",
  "Access depends on someone finding the right file at the worst possible moment.",
  "Sharing a sensitive detail means trusting an inbox or a group chat.",
];

const resolution = [
  "One encrypted vault for documents, assets, credentials and final wishes.",
  "A guided plan that shows exactly what is complete and what is still missing.",
  "Time-limited, revocable links — your beneficiaries never need an account.",
  "Every share, view and release is logged, scoped to one person, and reversible.",
];

export function ProblemSolution() {
  return (
    <section
      id="why"
      aria-label="Why a plan matters"
      className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20 cv-auto"
    >
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
          Why it matters
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Most legacies are not lost in court — they are lost in a drawer
        </h2>
        <p className="mt-4 text-muted-foreground">
          A will nobody can find, an account nobody knows exists, a password only you knew.
          LegacyVault turns scattered details into one organized, protected record.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <div className="h-full rounded-2xl border border-glass-border bg-surface/40 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="icon-tile size-10 rounded-xl text-muted-foreground">
                <CircleX className="size-5" aria-hidden />
              </span>
              <h3 className="text-lg font-semibold">Without a plan</h3>
            </div>
            <ul className="mt-6 space-y-4 text-sm leading-6 text-muted-foreground">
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
        </Reveal>
        <Reveal delay={0.1}>
          <div className="glass-highlight relative h-full overflow-hidden rounded-2xl border border-primary/25 bg-card/70 p-6 glass sm:p-8">
            <div
              className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full bg-brand-blue/15 blur-[90px]"
              aria-hidden
            />
            <div className="relative flex items-center gap-3">
              <span className="icon-tile size-10 rounded-xl text-primary">
                <ShieldCheck className="size-5" aria-hidden />
              </span>
              <h3 className="text-lg font-semibold">With LegacyVault</h3>
            </div>
            <ul className="relative mt-6 space-y-4 text-sm leading-6">
              {resolution.map((item) => (
                <li key={item} className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <span className="text-foreground/90">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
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
    <section id="capabilities" className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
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
                  "group glass-highlight h-full surface-interactive overflow-hidden glass",
                  flagship && "border-primary/20 bg-card/85",
                  "ai" in rest && "border-gradient-ai",
                )}
              >
                {/* On hover a cool wash rises from the top edge — the only moving
                    decoration, and it is skipped entirely by reduced motion. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(130%_90%_at_50%_-10%,color-mix(in_oklch,var(--brand-blue)_16%,transparent),transparent_70%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100 motion-reduce:transition-none"
                />
                <CardHeader className="relative gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "icon-tile size-11 rounded-xl transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105 motion-reduce:transition-none",
                        "ai" in rest ? "text-brand-purple" : "text-primary",
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="rounded-md border border-glass-border/70 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-muted-foreground/80 tabular-nums">
                      {String(index + 1).padStart(2, "0")}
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
      className="scroll-mt-24 border-y border-glass-border bg-surface/50 py-20 cv-auto"
    >
      <div className="mx-auto w-full max-w-7xl px-6">
        <Reveal className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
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
                className="group glass-highlight relative flex h-full surface-interactive flex-col gap-4 rounded-2xl p-5 glass"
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
                  <span className="font-heading text-2xl font-semibold text-foreground/15 tabular-nums">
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
      className="scroll-mt-24 border-y border-glass-border bg-surface/50 py-20 cv-auto"
    >
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
        <Reveal>
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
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
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-xs font-semibold text-primary tabular-nums">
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
          <div
            className="pointer-events-none absolute inset-8 rounded-full bg-brand-blue/10 blur-3xl"
            aria-hidden
          />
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
            <g transform="translate(184 184)" className="animate-shield-glow">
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

/* ── Access & roles ────────────────────────────────────────────────────────── */

/**
 * Each entry describes a real access boundary in the product: ownership,
 * beneficiary shares, emergency-access contacts and the advisor review portal.
 */
const roles = [
  {
    icon: Crown,
    name: "You (the owner)",
    scope: "Full control of your vault",
    points: [
      "Create, edit and finalize your plan.",
      "See every asset, document and audit entry.",
      "Approve, deny or revoke any release.",
    ],
  },
  {
    icon: Users,
    name: "Beneficiaries",
    scope: "Only the items you assign",
    points: [
      "Open assigned items through a scoped link.",
      "No account or password required.",
      "Access is time-limited and revocable.",
    ],
  },
  {
    icon: Siren,
    name: "Emergency contacts",
    scope: "Access only on request",
    points: [
      "Verify identity with a one-time code.",
      "Request time-boxed access — you decide.",
      "Expires automatically under your rule.",
    ],
  },
  {
    icon: Briefcase,
    name: "Advisors",
    scope: "Review and comment only",
    points: [
      "See only what you share to their portal.",
      "Review and comment in a separate workspace.",
      "No access to anything else in your vault.",
    ],
  },
];

export function AccessRoles() {
  return (
    <section id="roles" className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20 cv-auto">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
          Access &amp; roles
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Who sees what — and nothing more
        </h2>
        <p className="mt-4 text-muted-foreground">
          There is no “anyone with the link” mode. Every view is scoped to one person, one item and
          a window of time — and it can be revoked until the moment it is truly needed.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map(({ icon: Icon, name, scope, points }, index) => (
          <Reveal key={name} delay={index * 0.06}>
            <div className="glass-highlight flex h-full surface-interactive flex-col gap-4 rounded-2xl p-5 glass">
              <div className="flex items-center justify-between">
                <span className="icon-tile size-11 rounded-xl text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="rounded-md border border-glass-border/70 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-muted-foreground/80 tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <div>
                <h3 className="text-base font-semibold">{name}</h3>
                <p className="mt-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {scope}
                </p>
              </div>
              <ul className="mt-auto space-y-2 text-sm leading-6 text-muted-foreground">
                {points.map((point) => (
                  <li key={point} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Document lifecycle ────────────────────────────────────────────────────── */

/** The guarded path every stored item follows, drawn from the security model. */
const flowSteps = [
  {
    icon: FileUp,
    title: "Upload",
    detail:
      "Add a document or let the guided plan draft one. File type and size are checked before anything is accepted.",
  },
  {
    icon: Lock,
    title: "Encrypt",
    detail:
      "Sensitive fields are sealed with AES-256-GCM before storage; files stay in private buckets.",
  },
  {
    icon: Users,
    title: "Assign",
    detail:
      "Attach it to an asset and to specific people, with allocation rules enforced on the server.",
  },
  {
    icon: Fingerprint,
    title: "Verify",
    detail: "Any release asks for step-up re-verification, so a borrowed session cannot open it.",
  },
  {
    icon: KeyRound,
    title: "Release",
    detail:
      "A scoped, expiring link reaches exactly one person — and every view joins your audit trail.",
  },
];

export function DocumentFlow() {
  return (
    <section id="flow" className="relative scroll-mt-24 overflow-hidden py-24 cv-auto">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 h-[26rem] w-[min(70rem,120vw)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-blue/8 blur-[130px]"
      />
      <div className="relative mx-auto w-full max-w-7xl px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            Document lifecycle
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Follow one document from upload to release
          </h2>
          <p className="mt-4 text-muted-foreground">
            Every file travels the same guarded path. Nothing is shared until you decide, and each
            step leaves a record you can read back.
          </p>
        </Reveal>
        <div className="relative mt-16">
          {/* The connector only exists where the steps sit on one row. */}
          <div
            aria-hidden
            className="pointer-events-none absolute top-6 right-[10%] left-[10%] hidden h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent lg:block"
          />
          <ol className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-6">
            {flowSteps.map(({ icon: Icon, title, detail }, index) => (
              <li key={title} className="relative">
                <Reveal
                  delay={index * 0.08}
                  className="flex flex-col items-center gap-4 text-center"
                >
                  <span className="relative z-10 icon-tile size-12 rounded-full text-primary shadow-glass">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div>
                    <p className="font-mono text-[10px] font-medium tracking-wider text-muted-foreground/80 tabular-nums">
                      STEP {String(index + 1).padStart(2, "0")}
                    </p>
                    <h3 className="mt-1.5 text-base font-semibold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{detail}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ── Plans ─────────────────────────────────────────────────────────────────── */

/**
 * LegacyVault AI ships as a single account — `specs/001-baseline-product-spec`
 * defers billing entirely — so this section shows what a plan contains rather
 * than inventing prices or tiers.
 */
const planParts = [
  {
    icon: ScrollText,
    name: "Organise",
    summary: "Capture everything in one guided record.",
    items: [
      "Seven-step legacy plan with auto-save",
      "Encrypted document vault with version history",
      "Financial, physical and digital asset records",
    ],
  },
  {
    icon: TimerReset,
    name: "Protect",
    summary: "Decide who gets in, and when.",
    items: [
      "Dead Man’s Switch with staged escalation",
      "Emergency access for trusted contacts",
      "Scoped, expiring links — no accounts needed",
    ],
  },
  {
    icon: HeartHandshake,
    name: "Pass on",
    summary: "Hand it over calmly and completely.",
    items: [
      "Beneficiary allocations enforced server-side",
      "Video legacy messages",
      "Append-only audit trail of every action",
    ],
  },
];

export function Plans() {
  return (
    <section
      id="plans"
      className="scroll-mt-24 border-y border-glass-border bg-surface/50 py-20 cv-auto"
    >
      <div className="mx-auto w-full max-w-7xl px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">Plans</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Everything, in one account
          </h2>
          <p className="mt-4 text-muted-foreground">
            LegacyVault AI is not sold in slices. A single account covers the whole journey — from
            recording your first asset to releasing it to the right person.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {planParts.map(({ icon: Icon, name, summary, items }, index) => (
            <Reveal key={name} delay={index * 0.07}>
              <div className="glass-highlight flex h-full surface-interactive flex-col gap-5 rounded-2xl p-6 glass">
                <div className="flex items-center justify-between">
                  <span className="icon-tile size-11 rounded-xl text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="font-heading text-2xl font-semibold text-foreground/15 tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">{name}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{summary}</p>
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
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.1}>
          <div className="mt-6 flex flex-col items-start justify-between gap-5 rounded-2xl border border-glass-border bg-background/40 px-6 py-5 sm:flex-row sm:items-center">
            <p className="text-sm leading-6 text-muted-foreground">
              One account, no tiers — every capability above ships with LegacyVault AI.
            </p>
            <Link
              href="/sign-up"
              className={cn(
                buttonVariants({ size: "lg" }),
                "group h-11 shrink-0 bg-gradient-brand px-5",
              )}
            >
              Create your legacy plan
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                aria-hidden
              />
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── CTA ───────────────────────────────────────────────────────────────────── */

export function CtaSection() {
  return (
    <section className="mx-auto w-full max-w-7xl px-6 py-20 cv-auto">
      <Reveal>
        <div className="glass-highlight relative overflow-hidden rounded-3xl p-10 glass-strong sm:p-14">
          <div
            className="pointer-events-none absolute -top-28 -right-16 h-72 w-72 rounded-full bg-brand-blue/20 blur-[100px]"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute -bottom-32 left-0 h-72 w-72 rounded-full bg-brand-purple/14 blur-[110px]"
            aria-hidden
          />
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
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "group h-12 bg-gradient-brand px-6 text-base",
                  )}
                >
                  Create Your Legacy Plan
                  <ArrowRight
                    className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                    aria-hidden
                  />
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
                  className="flex items-center gap-2 rounded-lg border border-glass-border bg-background/40 px-4 py-3 backdrop-blur-sm"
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
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">Questions</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Frequently asked questions
        </h2>
      </Reveal>
      <Reveal delay={0.05} className="mt-10 space-y-3">
        {faqs.map((faq) => (
          <details
            key={faq.question}
            className="group glass-highlight rounded-2xl border border-glass-border bg-surface/40 px-5 transition-colors duration-300 open:border-primary/25 open:bg-surface/70"
          >
            <summary className="flex list-none items-center justify-between gap-4 rounded-xl py-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/45 [&::-webkit-details-marker]:hidden">
              {faq.question}
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <p className="pr-8 pb-5 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
          </details>
        ))}
      </Reveal>
    </section>
  );
}
