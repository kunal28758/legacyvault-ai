import Link from "next/link";
import {
  ArrowRight,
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
  Sparkles,
  TimerReset,
  Users,
  Video,
} from "lucide-react";

import { Reveal } from "@/components/shared/page-transition";
import { FaqList, type FaqItem } from "./faq-list";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/* ── Trust strip ───────────────────────────────────────────────────────────── */

/** Verifiable product facts only — no invented numbers and no customer claims. */
const metrics = [
  { value: "7", suffix: "", label: "guided plan steps" },
  { value: "256", suffix: "-bit", label: "AES-GCM encryption" },
  { value: "5", suffix: "", label: "security layers" },
  { value: "0", suffix: "", label: "guest accounts needed" },
];

const securityPrinciples = [
  { icon: Lock, label: "AES-256-GCM encryption" },
  { icon: Fingerprint, label: "Step-up verification" },
  { icon: Server, label: "Private storage" },
  { icon: ShieldCheck, label: "Audit trail" },
  { icon: KeyRound, label: "Expiring links" },
];

export function TrustStrip() {
  return (
    <section
      aria-label="Product facts and security principles"
      className="relative border-y border-glass-border bg-surface/60"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-success/40 to-transparent"
      />
      <div className="mx-auto w-full max-w-7xl px-6 py-14">
        <Reveal variant="depth">
          <div className="stagger grid grid-cols-2 gap-y-8 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-glass-border">
            {metrics.map(({ value, suffix, label }, index) => (
              <div
                key={label}
                className={cn(
                  "group sm:px-6",
                  index === 0 && "sm:pl-0",
                  index === metrics.length - 1 && "sm:pr-0",
                )}
              >
                <p className="font-heading text-4xl leading-none font-semibold tracking-tight tabular-nums transition-transform duration-200 group-hover:translate-x-0.5 sm:text-[3rem]">
                  {value}
                  {suffix && <span className="text-xl text-success">{suffix}</span>}
                </p>
                <p className="mt-2.5 text-sm leading-5 text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </Reveal>
        <Reveal variant="up">
          <ul className="mt-10 flex flex-wrap gap-2.5 border-t border-glass-border pt-8 text-sm text-muted-foreground sm:justify-center">
            {securityPrinciples.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="group inline-flex items-center gap-2 rounded-lg border border-success/20 bg-success/[0.04] px-3 py-1.5 transition-colors hover:border-success/40 hover:text-foreground"
              >
                <Icon
                  className="size-4 text-success transition-transform duration-200 group-hover:scale-110"
                  aria-hidden
                />
                {label}
              </li>
            ))}
          </ul>
        </Reveal>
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
  "Passwords, deeds, and policies scattered everywhere.",
  "No clear list of what exists or where originals are.",
  "Family struggles to find key files in emergencies.",
  "Sensitive info shared over risky chats or email.",
];

const resolution = [
  "One encrypted vault for files, assets, and wishes.",
  "Guided checklist showing exactly what’s missing.",
  "Scoped, expiring links — no beneficiary account needed.",
  "Every share and view logged and revocable.",
];

export function ProblemSolution() {
  return (
    <section
      id="why"
      aria-label="Why a plan matters"
      className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20 cv-auto"
    >
      <Reveal variant="parallax" className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
          Why it matters
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Everything important, easy to find
        </h2>
        <p className="mt-4 text-muted-foreground">
          Turn scattered accounts and paperwork into one protected record.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <Reveal variant="laneLeft">
          <div className="h-full rounded-2xl border border-glass-border bg-surface/40 p-6 transition-colors hover:border-border sm:p-8">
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
        <Reveal variant="laneRight" delay={0.1}>
          <div className="glass-shine glass-highlight relative h-full overflow-hidden rounded-2xl border border-success/30 bg-card/70 p-6 glass sm:p-8">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(50% 60% at 96% 0%, color-mix(in oklch, var(--success) 16%, transparent), transparent 72%)",
              }}
              aria-hidden
            />
            <div className="relative flex items-center gap-3">
              <span className="icon-tile size-10 rounded-xl text-success">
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
    title: "Digital Will & Plan",
    description: "7-step guided plan with auto-save, version history, and PDF export.",
  },
  {
    icon: Users,
    title: "Beneficiaries",
    description: "Assign assets per person with coverage matrix. No guest account needed.",
  },
  {
    icon: Coins,
    title: "Assets & Accounts",
    description: "Track financial, physical, and digital assets with encrypted secrets.",
  },
  {
    icon: FileLock2,
    title: "Document Vault",
    description: "Private uploads, folders, expiry tracking, and version history.",
  },
  {
    icon: TimerReset,
    title: "Dead Man’s Switch",
    description: "Scheduled check-ins with staged reminders before any release.",
  },
  {
    icon: Siren,
    title: "Emergency Access",
    description: "OTP-verified requests with your approval or timeout rules.",
  },
  {
    icon: Video,
    title: "Video Legacy",
    description: "Record personal messages delivered only when conditions are met.",
  },
  {
    icon: Sparkles,
    ai: true,
    title: "AI Assistant",
    description: "Draft and review faster — nothing saves without your confirmation.",
  },
];

export function Capabilities() {
  return (
    <section id="capabilities" className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20">
      <Reveal variant="parallax" className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
          Key capabilities
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Everything you need, in one vault
        </h2>
        <p className="mt-4 text-muted-foreground">
          Encrypted at rest, confirmed by you, and audited end to end.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {capabilities.map(({ icon: Icon, title, description, ...rest }, index) => {
          const flagship = index < 2;
          const laneVariant = flagship
            ? index === 0
              ? "laneLeft"
              : "laneRight"
            : (index - 2) % 3 === 0
              ? "laneLeft"
              : (index - 2) % 3 === 1
                ? "laneCenter"
                : "laneRight";
          return (
            <Reveal
              key={title}
              variant={laneVariant}
              delay={index * 0.05}
              className={flagship ? "lg:col-span-3" : "lg:col-span-2"}
            >
              <Card
                className={cn(
                  "group glass-shine glass-highlight h-full surface-interactive overflow-hidden glass",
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
                    <span className="rounded-md border border-glass-border/70 px-1.5 py-0.5 font-mono text-[11px] font-medium tracking-wider text-muted-foreground/80 tabular-nums">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <CardTitle className="text-base">{title}</CardTitle>
                  <CardDescription className="leading-6">{description}</CardDescription>
                  {index === 0 && (
                    <div className="mt-3 space-y-2 rounded-lg border border-glass-border bg-surface/40 p-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">Sample draft progress</span>
                        <span className="font-mono font-medium text-success tabular-nums">
                          5/7 steps
                        </span>
                      </div>
                      <div className="grid grid-cols-7 gap-1" aria-hidden>
                        {[1, 1, 1, 1, 1, 0, 0].map((done, i) => (
                          <span
                            key={i}
                            className={cn("h-1.5 rounded-sm", done ? "bg-success" : "bg-muted/70")}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  {index === 1 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-glass-border bg-surface/40 p-3">
                      <div className="flex items-center -space-x-2" aria-hidden>
                        {["AM", "PM", "RV"].map((init, i) => (
                          <span
                            key={init}
                            className={cn(
                              "flex size-7 items-center justify-center rounded-md border border-background text-[11px] font-semibold",
                              i === 0
                                ? "bg-primary/20 text-primary"
                                : i === 1
                                  ? "bg-success/20 text-success"
                                  : "bg-brand-cyan/20 text-brand-cyan",
                            )}
                          >
                            {init}
                          </span>
                        ))}
                      </div>
                      <span className="rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                        Coverage matrix
                      </span>
                    </div>
                  )}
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
    title: "Upload",
    description: "Store files and assets with sensitive fields encrypted.",
  },
  {
    icon: ScrollText,
    title: "Organize",
    description: "Complete the 7-step plan at your own pace.",
  },
  {
    icon: Users,
    title: "Assign",
    description: "Pick who receives each asset or document.",
  },
  {
    icon: ShieldCheck,
    title: "Protect",
    description: "Set check-ins, MFA, and emergency rules.",
  },
  {
    icon: HeartHandshake,
    title: "Pass on",
    description: "Deliver expiring, revocable links when needed.",
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-24 border-y border-glass-border bg-surface/50 py-20 cv-auto"
    >
      <div className="mx-auto w-full max-w-7xl px-6">
        <Reveal variant="parallax" className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            How LegacyVault works
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            From scattered files to protected plan
          </h2>
        </Reveal>
        <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className={cn(
                "group glass-shine glass-highlight relative flex h-full surface-interactive flex-col gap-4 rounded-2xl p-5 glass",
                index === 0
                  ? "scroll-lane-left"
                  : index === steps.length - 1
                    ? "scroll-lane-right"
                    : "scroll-lane-center",
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    "icon-tile size-11 rounded-xl transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105",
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
      </div>
    </section>
  );
}

/* ── Security layers ───────────────────────────────────────────────────────── */

const layers = [
  { title: "Identity", detail: "Clerk sign-in, MFA, and step-up checks." },
  { title: "Authorization", detail: "Server-side ownership and role checks." },
  { title: "Database", detail: "Row-level security and guarded SQL." },
  { title: "Encryption", detail: "AES-256-GCM for sensitive fields." },
  { title: "Audit", detail: "Append-only log of every action." },
];

export function SecurityLayers() {
  return (
    <section
      id="security"
      className="scroll-mt-24 border-y border-glass-border bg-surface/50 py-20 cv-auto"
    >
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
        <Reveal variant="laneLeft">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            Security & trust
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Five layers of defense
          </h2>
          <p className="mt-4 text-muted-foreground">
            Private by default, encrypted before storage, and confirmed before changes.
          </p>
          <ul className="mt-8 space-y-4">
            {layers.map((layer, index) => (
              <li key={layer.title} className="group flex gap-4">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-xs font-semibold text-primary tabular-nums transition-transform duration-200 group-hover:scale-110">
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
        <Reveal
          variant="depth"
          delay={0.1}
          className="relative mx-auto aspect-square w-full max-w-md"
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(52% 52% at 50% 50%, color-mix(in oklch, var(--brand-blue) 18%, transparent), transparent 72%)",
            }}
            aria-hidden
          />
          <svg
            viewBox="0 0 400 400"
            className="relative size-full scroll-scrub-spin"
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
                  className={
                    index % 2 === 0
                      ? index === 2
                        ? "animate-spin-slow-reverse"
                        : "animate-spin-slow"
                      : undefined
                  }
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
              <g className="animate-shield-glow">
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
    name: "Owner",
    scope: "Full control",
    points: ["Edit and finalize plan.", "View all records & logs.", "Revoke any link anytime."],
  },
  {
    icon: Users,
    name: "Beneficiaries",
    scope: "Assigned items only",
    points: ["Scoped email link.", "No account needed.", "Time-limited & revocable."],
  },
  {
    icon: Siren,
    name: "Emergency",
    scope: "Request-based access",
    points: ["One-time code check.", "Owner or timeout approval.", "Auto-expires on schedule."],
  },
  {
    icon: Briefcase,
    name: "Advisors",
    scope: "Review only",
    points: ["Read-only review portal.", "Section comments only.", "Zero vault access."],
  },
];

export function AccessRoles() {
  return (
    <section id="roles" className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20 cv-auto">
      <Reveal variant="parallax" className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
          Access &amp; roles
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Who sees what — and nothing more
        </h2>
        <p className="mt-4 text-muted-foreground">
          No public links. Every view is scoped to one person and revocable anytime.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map(({ icon: Icon, name, scope, points }, index) => (
          <Reveal
            key={name}
            variant={
              index === 0 ? "laneLeft" : index === roles.length - 1 ? "laneRight" : "laneCenter"
            }
            delay={index * 0.06}
          >
            <div className="group glass-shine glass-highlight flex h-full surface-interactive flex-col gap-4 rounded-2xl p-5 glass">
              <div className="flex items-center justify-between">
                <span className="icon-tile size-11 rounded-xl text-primary transition-transform duration-200 group-hover:scale-105">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="rounded-md border border-glass-border/70 px-1.5 py-0.5 font-mono text-[11px] font-medium tracking-wider text-muted-foreground/80 tabular-nums">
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
  { icon: FileUp, title: "Upload", detail: "Type and size checked privately." },
  { icon: Lock, title: "Encrypt", detail: "AES-256-GCM before storage." },
  { icon: Users, title: "Assign", detail: "Linked to assets and people." },
  { icon: Fingerprint, title: "Verify", detail: "Step-up check before release." },
  { icon: KeyRound, title: "Release", detail: "Scoped link, fully audited." },
];

export function DocumentFlow() {
  return (
    <section id="flow" className="relative scroll-mt-24 overflow-hidden py-24 cv-auto">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(55% 65% at 50% 50%, color-mix(in oklch, var(--brand-blue) 10%, transparent), transparent 72%)",
        }}
      />
      <div className="relative mx-auto w-full max-w-7xl px-6">
        <Reveal variant="parallax" className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            Document lifecycle
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Follow one document from upload to release
          </h2>
          <p className="mt-4 text-muted-foreground">
            One guarded path. Nothing is shared until you say so.
          </p>
        </Reveal>
        <div className="relative mt-16">
          {/* Flowing dashed SVG connector + glowing GPU traveler (Step 01 → Step 05). */}
          <svg
            aria-hidden
            viewBox="0 0 1000 4"
            preserveAspectRatio="none"
            className="pointer-events-none absolute top-6 right-[10%] left-[10%] hidden h-1 w-[80%] scroll-scrub-draw lg:block"
          >
            <line
              x1="0"
              y1="2"
              x2="1000"
              y2="2"
              stroke="var(--brand-blue)"
              strokeOpacity="0.55"
              strokeWidth="2"
              strokeDasharray="10 6"
              className="animate-flow-dash"
            />
          </svg>
          <div
            aria-hidden
            className="pointer-events-none absolute top-6 right-[10%] left-[10%] hidden h-0 lg:block"
          >
            <div className="h-0 w-full animate-flow-traveler">
              <span className="block size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-cyan shadow-[0_0_12px_3px_color-mix(in_oklch,var(--brand-cyan)_70%,transparent)]" />
            </div>
          </div>
          <ol className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-6">
            {flowSteps.map(({ icon: Icon, title, detail }, index) => (
              <li key={title} className="group relative">
                <Reveal
                  variant="scale"
                  delay={index * 0.08}
                  className="flex flex-col items-center gap-4 text-center"
                >
                  <span className="relative z-10 icon-tile size-12 rounded-full text-primary shadow-glass transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105">
                    <span
                      aria-hidden
                      style={{ animationDelay: `${index * 1.125}s` }}
                      className={cn(
                        "pointer-events-none absolute inset-0 animate-flow-step-ring rounded-full border-2",
                        index === flowSteps.length - 1
                          ? "border-success/80 shadow-[0_0_18px_-2px_var(--success)]"
                          : "border-brand-cyan/75 shadow-[0_0_16px_-2px_var(--brand-cyan)]",
                      )}
                    />
                    <Icon
                      className={cn("size-5", index === flowSteps.length - 1 && "text-success")}
                      aria-hidden
                    />
                  </span>
                  <div>
                    <p className="font-mono text-[11px] font-medium tracking-wider text-muted-foreground/80 tabular-nums">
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
        <Reveal variant="parallax" className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">Plans</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Everything, in one account
          </h2>
          <p className="mt-4 text-muted-foreground">
            One account includes every feature — no split tiers.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {planParts.map(({ icon: Icon, name, summary, items }, index) => (
            <Reveal
              key={name}
              variant={index === 0 ? "laneLeft" : index === 1 ? "laneCenter" : "laneRight"}
              delay={index * 0.07}
            >
              <div className="group glass-shine glass-highlight flex h-full surface-interactive flex-col gap-5 rounded-2xl p-6 glass">
                <div className="flex items-center justify-between">
                  <span className="icon-tile size-11 rounded-xl text-primary transition-transform duration-200 group-hover:scale-105">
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
      <Reveal variant="laneCenter">
        <div className="glass-shine glass-highlight lv-emerald-beam relative overflow-hidden rounded-3xl border border-success/25 p-10 glass-strong sm:p-14">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(45% 65% at 96% 0%, color-mix(in oklch, var(--brand-blue) 22%, transparent), transparent 70%), radial-gradient(48% 65% at 4% 100%, color-mix(in oklch, var(--success) 20%, transparent), transparent 70%)",
            }}
            aria-hidden
          />
          <div className="relative grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Start your legacy plan today
              </h2>
              <p className="mt-4 max-w-xl text-muted-foreground">
                Drafts auto-save. Nothing is final until you confirm it.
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
                  className="flex items-center gap-2 rounded-lg border border-glass-border bg-background/45 px-4 py-3"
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

const faqs: FaqItem[] = [
  {
    id: "faq-privacy",
    question: "Who can see what I store?",
    answer:
      "Only you. Files stay private and sensitive fields are encrypted. Beneficiaries only see what you explicitly share.",
  },
  {
    id: "faq-accounts",
    question: "Do beneficiaries need an account?",
    answer: "No — they open assigned items with a secure, expiring email link.",
  },
  {
    id: "faq-dms",
    question: "What if I stop checking in?",
    answer:
      "Reminders and a grace period run first, then trusted contacts are notified. You can recover anytime with 2FA.",
  },
  {
    id: "faq-ai",
    question: "Does AI change my plan automatically?",
    answer: "No. Nothing is saved until you review and confirm it.",
  },
  {
    id: "faq-deletion",
    question: "Can I delete my account?",
    answer: "Yes — schedule deletion (30-day undo) or delete permanently anytime after exporting.",
  },
  {
    id: "faq-legal",
    question: "Is this legal advice?",
    answer: "No. LegacyVault AI organizes and protects information; it is not a law firm.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto w-full max-w-3xl scroll-mt-24 px-6 py-20 cv-auto">
      <Reveal variant="parallax" className="mb-8">
        <p className="text-xs font-semibold tracking-[0.2em] text-success uppercase">Questions</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Frequently asked questions
        </h2>
      </Reveal>
      <Reveal variant="depth">
        <FaqList items={faqs} />
      </Reveal>
      <Reveal variant="up">
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/25 bg-success/[0.04] px-4 py-3 text-sm">
          <span className="text-muted-foreground">Ready to protect your family’s essentials?</span>
          <Link
            href="/sign-up"
            className="inline-flex min-h-10 items-center gap-1.5 px-1 font-medium text-success underline-offset-4 hover:underline md:min-h-0"
          >
            Get started free
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
