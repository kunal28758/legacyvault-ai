"use client";

import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Coins,
  FileText,
  Gauge,
  HeartHandshake,
  ListChecks,
  ScanSearch,
  ScrollText,
  ShieldCheck,
  Sparkles,
  TimerReset,
  Upload,
  UserPlus,
  Users,
  Video,
  Wallet,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ActionList } from "@/components/legacy/action-list";
import { ReadinessPanel } from "@/components/legacy/readiness-panel";
import { ActivityFeed } from "@/components/shared/activity-feed";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressRing } from "@/components/shared/progress-card";
import { QuickAction } from "@/components/shared/quick-action";
import { StatCard, type StatAccent } from "@/components/shared/stat-card";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useActivity } from "@/hooks/use-activity";
import { useAIAvailability } from "@/hooks/use-ai";
import { useCheckIn, useDeadManSwitch } from "@/hooks/use-dead-man-switch";
import { useLegacyState, type LegacyState } from "@/hooks/use-legacy-snapshot";
import { useNow } from "@/hooks/use-now";
import { useProfile } from "@/hooks/use-profile";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import { useVideos } from "@/hooks/use-videos";
import { ApiError } from "@/lib/client/api-client";
import { CHECK_IN_STATES, dmsView } from "@/lib/client/dms-presentation";
import {
  countEncryptedFields,
  securityBand,
  securityChecks,
  securityScore,
  type SecurityCheck,
} from "@/lib/client/security-checks";
import { formatDate, formatRelative, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

function greeting(now: number): string {
  const hour = new Date(now).getHours();
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const TONE_TILE: Record<StatusTone, string> = {
  neutral: "text-muted-foreground",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-primary",
  ai: "text-brand-purple",
};

/** Card heading used across the Command Centre: icon tile, title, context, action. */
function PanelHeader({
  icon: Icon,
  title,
  description,
  action,
  tone = "info",
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  tone?: StatusTone;
}) {
  return (
    <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
      <div className="flex min-w-0 items-start gap-3">
        <span className={cn("icon-tile size-9", TONE_TILE[tone])}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 space-y-0.5">
          <CardTitle className="text-[15px]">{title}</CardTitle>
          {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </CardHeader>
  );
}

function SectionSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

function canCheckIn(state: LegacyState | null): boolean {
  return Boolean(state && CHECK_IN_STATES.includes(state.snapshot.dms.status));
}

function cleanDisplayFirstName(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.includes("@")) return null;
  return trimmed.split(/\s+/)[0] || null;
}

function kpiSecurityScore(
  state: LegacyState,
  dms: ReturnType<typeof useDeadManSwitch>["data"],
  hasId: boolean,
) {
  const s = state.snapshot;
  const checks = securityChecks({
    mfaEnabled: s.security.mfaEnabled,
    emailVerified: s.security.emailVerified,
    alternateEmail: s.security.recoveryEmail ? "on-file" : null,
    beneficiaryCount: s.beneficiaries.total,
    activeBeneficiaryCount: s.beneficiaries.active,
    pendingBeneficiaryCount: s.beneficiaries.pending,
    planFinalized: s.plan.finalized,
    planHasDraft: s.plan.exists && !s.plan.finalized,
    deadManSwitch: dms ?? state.records.dms ?? null,
    emergencyContactCount: s.emergency.contacts,
    encryptedFieldCount: countEncryptedFields({
      hasIdentificationDetails: hasId,
      assets: state.records.assets,
      documents: state.records.documents,
    }),
  });
  const score = securityScore(checks);
  return { checks, score, band: securityBand(score, checks) };
}

const TONE_TO_STAT_ACCENT: Record<StatusTone, StatAccent> = {
  neutral: "neutral",
  success: "success",
  warning: "warning",
  danger: "danger",
  info: "blue",
  ai: "purple",
};

/**
 * Command Centre: what is my state, what needs attention, is my legacy ready,
 * what should I do next. The greeting renders immediately; each section fills
 * in from the shared legacy state as its data arrives.
 */
export function DashboardView({ firstName }: { firstName: string | null }) {
  const now = useNow();
  const profile = useProfile();
  const videos = useVideos();
  const { state, isPending, isError, refetch } = useLegacyState();
  const dms = useDeadManSwitch({ enabled: Boolean(state) });
  const displayFirstName =
    cleanDisplayFirstName(profile.data?.name) ?? cleanDisplayFirstName(firstName);
  const attention = state
    ? state.open.filter((action) => action.priority !== "RECOMMENDED").length
    : null;
  const recommendations = state ? state.open.length - (attention ?? 0) : 0;
  const willLabel =
    state?.snapshot.plan.status === "DRAFT"
      ? "Continue Will"
      : state?.snapshot.plan.finalized
        ? "Review Will"
        : "Create Will";

  const hasId = Boolean(profile.data?.hasIdentificationDetails);
  const sec = state ? kpiSecurityScore(state, dms.data, hasId) : null;
  const secTone: StatusTone = sec ? sec.band.tone : "neutral";
  const readinessScore = state?.readiness.score ?? null;
  const readinessTone: StatusTone =
    readinessScore === null
      ? "neutral"
      : readinessScore >= 80
        ? "success"
        : readinessScore >= 40
          ? "warning"
          : "info";
  const videoTotal = videos.data ? (videos.data.total ?? videos.data.items.length) : 0;
  const vaultItems = state
    ? state.snapshot.documents.total + state.snapshot.assets.total + videoTotal
    : null;
  const dmsMeta = state ? dmsView(state.snapshot.dms.status) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          now
            ? new Intl.DateTimeFormat("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
              }).format(now)
            : "\u00A0"
        }
        title={`${now ? greeting(now) : "Welcome back"}${displayFirstName ? `, ${displayFirstName}` : ""}.`}
        description={
          attention === null
            ? "Checking your legacy…"
            : attention > 0
              ? `You have ${pluralize(attention, "action")} requiring attention${recommendations ? `, plus ${pluralize(recommendations, "recommendation")}` : ""}.`
              : "Nothing requires your attention. Your legacy is up to date."
        }
        actions={
          <>
            <Button variant="ai" nativeButton={false} render={<Link href="/ai" prefetch={false} />}>
              <Sparkles data-icon="inline-start" />
              Ask Copilot
            </Button>
            <Button
              nativeButton={false}
              render={<Link href="/documents?upload=1" prefetch={false} />}
            >
              <Upload data-icon="inline-start" />
              Upload Document
            </Button>
          </>
        }
      />

      {isError && (
        <ErrorState
          title="Could not load legacy data"
          description="Nothing changed. Try again in a moment."
          onRetry={refetch}
        />
      )}

      {/* Live KPI strip — computed purely from real vault & security state */}
      <div className="grid grid-cols-1 gap-3 min-[375px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Readiness score"
          value={readinessScore !== null ? `${readinessScore}%` : "—"}
          icon={Gauge}
          accent={TONE_TO_STAT_ACCENT[readinessTone]}
          href="/legacy-plan"
          hint={
            state ? (
              <span className="block space-y-1.5">
                <Progress value={readinessScore ?? 0} aria-label="Readiness percentage">
                  <ProgressTrack className="h-1.5">
                    <ProgressIndicator className="rounded-full bg-gradient-brand" />
                  </ProgressTrack>
                </Progress>
                <span>
                  {state.readiness.categories.filter((c) => c.score === 100).length}/6 areas
                  complete
                </span>
              </span>
            ) : (
              "Measuring live account state…"
            )
          }
        />
        <StatCard
          label="Security score"
          value={sec ? `${sec.score}/100` : "—"}
          icon={ShieldCheck}
          accent={TONE_TO_STAT_ACCENT[secTone]}
          href={
            state && !state.snapshot.security.mfaEnabled
              ? "/settings?tab=security"
              : "/security-center"
          }
          hint={sec ? `${sec.band.label} · ${sec.band.summary}` : "Checking controls…"}
        />
        <StatCard
          label="Vault holdings"
          value={vaultItems !== null ? vaultItems : "—"}
          icon={Wallet}
          accent="cyan"
          href="/documents"
          hint={
            state
              ? `${state.snapshot.documents.total} docs · ${state.snapshot.assets.total} assets · ${videoTotal} videos`
              : "Counting private records…"
          }
        />
        <StatCard
          label="Emergency switch"
          value={dmsMeta ? dmsMeta.label : "—"}
          icon={TimerReset}
          accent={dmsMeta ? TONE_TO_STAT_ACCENT[dmsMeta.tone] : "neutral"}
          href="/dead-man-switch"
          hint={
            state
              ? state.snapshot.dms.status === "ACTIVE" && state.snapshot.dms.nextCheckInAt
                ? `Next check-in ${formatRelative(state.snapshot.dms.nextCheckInAt, Math.max(now, Date.parse(state.snapshot.dms.nextCheckInAt)))}`
                : `${pluralize(state.snapshot.dms.trustedContacts, "trusted contact")} configured`
              : "Checking release monitor…"
          }
        />
      </div>

      {/* Action Centre + Legacy Readiness */}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="glass-highlight scroll-reveal glass lg:col-span-3">
          <PanelHeader
            icon={ListChecks}
            tone={
              state?.open.some((a) => a.priority === "CRITICAL")
                ? "danger"
                : attention
                  ? "warning"
                  : "success"
            }
            title="Action Centre"
            description={
              state
                ? state.open.length
                  ? "Prioritized from your own account"
                  : "You are all caught up"
                : "Gathering your actions…"
            }
            action={
              <Button
                variant="ghost"
                size="sm"
                nativeButton={false}
                render={<Link href="/actions" prefetch={false} />}
              >
                View all{state ? ` (${state.open.length})` : ""}
                <ArrowRight data-icon="inline-end" />
              </Button>
            }
          />
          <CardContent>
            {!state ? (
              isPending ? (
                <SectionSkeleton />
              ) : null
            ) : state.open.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl border border-success/20 bg-success/5 px-4 py-6 text-sm">
                <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
                Every action is complete. New ones appear as your legacy changes.
              </div>
            ) : (
              <ActionList actions={state.open.slice(0, 5)} label="Top actions" compact />
            )}
          </CardContent>
        </Card>

        <Card className="glass-highlight scroll-reveal glass lg:col-span-2">
          <PanelHeader
            icon={Gauge}
            title="Legacy Readiness"
            description="Six areas, every point explained"
          />
          <CardContent>
            {state ? (
              <ReadinessPanel
                breakdown={state.readiness}
                nextAction={state.open[0]}
                showMissing={false}
              />
            ) : (
              <SectionSkeleton rows={5} />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Security, vault, deadlines */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <SecurityHealthCard state={state} />
        <VaultOverviewCard state={state} />
        <DeadlinesCard state={state} now={now} />
      </div>

      {/* Activity, quick actions, copilot */}
      <div className="grid gap-4 lg:grid-cols-5">
        <RecentActivityCard />
        <div className="space-y-4 lg:col-span-2">
          <section aria-labelledby="quick-actions" className="space-y-2.5">
            <h2
              id="quick-actions"
              className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase"
            >
              Quick actions
            </h2>
            <QuickActions willLabel={willLabel} checkInAvailable={canCheckIn(state)} />
          </section>
          <IntelligenceCard state={state} />
          <ExecutionCard state={state} now={now} />
          <CopilotCard state={state} />
        </div>
      </div>
    </div>
  );
}

const CHECK_ICON: Record<SecurityCheck["status"], { icon: LucideIcon; className: string }> = {
  good: { icon: CheckCircle2, className: "text-success" },
  attention: { icon: AlertTriangle, className: "text-warning" },
  risk: { icon: XCircle, className: "text-destructive" },
};

/** Modern weighted Security Health panel built from real account & vault state. */
function SecurityHealthCard({ state }: { state: LegacyState | null }) {
  const dms = useDeadManSwitch({ enabled: Boolean(state) });
  const profile = useProfile();
  if (!state) {
    return (
      <Card className="scroll-reveal glass">
        <PanelHeader icon={ShieldCheck} title="Security health" />
        <CardContent>
          <SectionSkeleton rows={3} />
        </CardContent>
      </Card>
    );
  }
  const { checks, score, band } = kpiSecurityScore(
    state,
    dms.data,
    Boolean(profile.data?.hasIdentificationDetails),
  );
  const passed = checks.filter((check) => check.status === "good").length;
  const gaps = checks
    .filter((check) => check.status !== "good")
    .sort((a, b) => b.weight - b.earned - (a.weight - a.earned));
  const topFix = gaps[0];
  const mfaOn = state.snapshot.security.mfaEnabled;
  const dmsStatus = state.snapshot.dms.status;
  const dmsChip =
    dmsStatus === "ACTIVE" || dmsStatus === "REMINDER_SENT" || dmsStatus === "GRACE_PERIOD"
      ? { label: "DMS On", tone: "text-success border-success/30 bg-success/10" }
      : dmsStatus === "PAUSED"
        ? { label: "DMS Paused", tone: "text-warning border-warning/30 bg-warning/10" }
        : ["ESCALATING", "RELEASING", "RELEASED"].includes(dmsStatus)
          ? {
              label: "DMS Urgent",
              tone: "text-destructive border-destructive/30 bg-destructive/10",
            }
          : { label: "DMS Off", tone: "text-destructive border-destructive/30 bg-destructive/10" };

  return (
    <Card className="glass-highlight flex scroll-reveal-3d flex-col border-success/20 glass">
      <PanelHeader
        icon={ShieldCheck}
        tone={band.tone}
        title="Security health"
        description={`${passed}/${checks.length} active · ${gaps.length ? `${gaps.length} gap${gaps.length === 1 ? "" : "s"}` : "Fully configured"}`}
        action={<StatusBadge tone={band.tone}>{band.label}</StatusBadge>}
      />
      <CardContent className="flex flex-1 flex-col gap-4">
        {/* Hero score row + live posture chips */}
        <div className="flex flex-col items-start gap-3 rounded-xl border border-glass-border bg-surface/45 p-3 sm:flex-row sm:items-center sm:gap-4">
          <ProgressRing
            value={score}
            size={78}
            stroke={7}
            tone={band.tone}
            caption="/ 100"
            label={`Security score ${score} out of 100`}
          />
          <div className="min-w-0 flex-1 space-y-2.5">
            <p className="text-sm leading-5 font-medium text-foreground">{band.summary}</p>
            {/* Segmented weight meter — each bar equals that control's real point share */}
            <div
              className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted/60"
              role="img"
              aria-label={`Security weight breakdown: ${score} of 100 points earned`}
            >
              {checks.map((check) => {
                const barTone =
                  check.status === "good"
                    ? "bg-success"
                    : check.earned > 0
                      ? "bg-warning"
                      : check.status === "risk"
                        ? "bg-destructive/55"
                        : "bg-muted-foreground/20";
                return (
                  <span
                    key={check.id}
                    title={`${check.title}: ${check.earned}/${check.weight} pts`}
                    style={{ width: `${check.weight}%` }}
                    className={cn("h-full transition-colors", barTone)}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold tracking-wide uppercase">
              <span
                className={cn(
                  "rounded-md border px-1.5 py-0.5",
                  mfaOn
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-destructive/30 bg-destructive/10 text-destructive",
                )}
              >
                {mfaOn ? "2FA On" : "2FA Off"}
              </span>
              <span className={cn("rounded-md border px-1.5 py-0.5", dmsChip.tone)}>
                {dmsChip.label}
              </span>
              <span
                className={cn(
                  "rounded-md border px-1.5 py-0.5",
                  state.snapshot.security.emailVerified
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-warning/30 bg-warning/10 text-warning",
                )}
              >
                {state.snapshot.security.emailVerified ? "Email OK" : "Email Unverified"}
              </span>
            </div>
          </div>
        </div>

        {/* Top missing fixes sorted by real point impact */}
        {gaps.length > 0 ? (
          <ul className="space-y-1.5" aria-label="Top security improvements">
            {gaps.slice(0, 3).map((check) => {
              const { icon: Icon, className } = CHECK_ICON[check.status];
              const gain = check.weight - check.earned;
              return (
                <li key={check.id}>
                  <Link
                    href={check.href ?? "/security-center"}
                    prefetch={false}
                    className="group flex min-h-11 items-center gap-2.5 rounded-lg border border-glass-border/80 bg-surface/35 px-3 py-2 text-sm transition-colors outline-none hover:border-primary/35 hover:bg-primary/[0.04] focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9"
                  >
                    <Icon className={cn("size-4 shrink-0", className)} aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium">{check.title}</span>
                    <span className="shrink-0 rounded-md border border-success/25 bg-success/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-success tabular-nums">
                      +{gain}
                    </span>
                    <ArrowRight
                      className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                      aria-hidden
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/8 px-3 py-2.5 text-sm text-success">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            All 8 security controls active.
          </div>
        )}

        <div className="mt-auto flex flex-col gap-2 sm:flex-row">
          {topFix?.href && topFix.action && (
            <Button
              size="sm"
              className="min-h-10 flex-1 sm:min-h-8"
              nativeButton={false}
              render={<Link href={topFix.href} prefetch={false} />}
            >
              {topFix.action}
            </Button>
          )}
          <Button
            variant={topFix?.action ? "secondary" : "default"}
            size="sm"
            className="min-h-10 flex-1 sm:min-h-8"
            nativeButton={false}
            render={<Link href="/security-center" prefetch={false} />}
          >
            Security Centre
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function VideoCount() {
  const videos = useVideos();
  return <>{videos.data ? String(videos.data.total ?? videos.data.items.length) : "—"}</>;
}

function VaultOverviewCard({ state }: { state: LegacyState | null }) {
  const s = state?.snapshot;
  const rows: {
    icon: LucideIcon;
    label: string;
    value: React.ReactNode;
    hint: string;
    href: string;
  }[] = s
    ? [
        {
          icon: FileText,
          label: "Documents",
          value: String(s.documents.total),
          hint: `${s.documents.shared} shared · ${s.documents.categorized} categorized`,
          href: "/documents",
        },
        {
          icon: Wallet,
          label: "Assets",
          value: String(s.assets.total),
          hint: `${s.assets.assigned} assigned · ${s.assets.digital} digital`,
          href: "/assets",
        },
        {
          icon: Users,
          label: "Beneficiaries",
          value: String(s.beneficiaries.total),
          hint: `${s.beneficiaries.active} active · ${s.beneficiaries.pending} pending`,
          href: "/beneficiaries",
        },
        {
          icon: Video,
          label: "Video messages",
          value: <VideoCount />,
          hint: "Delivered on your conditions",
          href: "/video-legacy",
        },
      ]
    : [];
  return (
    <Card className="scroll-reveal glass">
      <PanelHeader
        icon={FileText}
        title="Vault overview"
        description="What your vault holds today"
      />
      <CardContent>
        {!s ? (
          <SectionSkeleton rows={4} />
        ) : (
          <ul className="divide-y divide-border/60">
            {rows.map((row) => (
              <li key={row.label}>
                <Link
                  href={row.href}
                  prefetch={false}
                  className="group flex items-center gap-3 rounded-lg py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="icon-tile size-8 text-primary">
                    <row.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{row.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{row.hint}</span>
                  </span>
                  <span className="font-heading text-xl font-semibold tabular-nums">
                    {row.value}
                  </span>
                  <ArrowRight
                    className="size-3.5 text-muted-foreground opacity-65 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function DeadlinesCard({ state, now }: { state: LegacyState | null; now: number }) {
  const dated = state?.open.filter((action) => action.deadline) ?? [];
  return (
    <Card className="scroll-reveal-3d glass md:col-span-2 xl:col-span-1">
      <PanelHeader
        icon={CalendarClock}
        title="Upcoming deadlines"
        description="Check-ins, decisions and document expiry"
      />
      <CardContent className="space-y-3">
        {!state ? (
          <SectionSkeleton rows={3} />
        ) : (
          <>
            {dated.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
                No upcoming deadlines yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {dated.slice(0, 4).map((action) => {
                  const overdue = Date.parse(action.deadline!) < now;
                  return (
                    <li key={action.id}>
                      <Link
                        href={action.href}
                        prefetch={false}
                        className="flex items-center gap-3 rounded-lg border border-border/70 bg-surface/40 px-3 py-2 text-sm outline-none hover:border-primary/30 focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <span className="min-w-0 flex-1 truncate">{action.title}</span>
                        <span
                          className={cn(
                            "shrink-0 text-xs tabular-nums",
                            overdue ? "font-medium text-destructive" : "text-muted-foreground",
                          )}
                        >
                          {overdue ? "Overdue" : formatDate(action.deadline!)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The emergency release workflow at a glance. Derived from the shared legacy
 * state, so it adds no request and never holds up the rest of the page.
 */
function ExecutionCard({ state, now }: { state: LegacyState | null; now: number }) {
  if (!state) {
    return (
      <Card className="scroll-reveal glass">
        <PanelHeader icon={TimerReset} title="Emergency plan" />
        <CardContent>
          <SectionSkeleton rows={2} />
        </CardContent>
      </Card>
    );
  }
  const dms = state.snapshot.dms;
  const view = dmsView(dms.status);
  const armed = !["INACTIVE", "PAUSED"].includes(dms.status);
  const facts = [
    dms.status === "ACTIVE" && dms.nextCheckInAt
      ? `Next check-in ${formatRelative(dms.nextCheckInAt, Math.max(now, Date.parse(dms.nextCheckInAt)))}`
      : null,
    armed ? `${pluralize(dms.releaseScopeSize, "resource")} configured for release` : null,
    armed ? `${pluralize(dms.trustedContacts, "trusted contact")}` : null,
    dms.unavailableScopeItems
      ? `${pluralize(dms.unavailableScopeItems, "selected item")} no longer exist`
      : null,
    dms.liveReleaseLinks ? `${pluralize(dms.liveReleaseLinks, "release link")} open` : null,
  ].filter((fact): fact is string => fact !== null);
  return (
    <Card className="scroll-reveal glass">
      <PanelHeader
        icon={TimerReset}
        tone={view.tone}
        title="Emergency plan"
        description={<>Dead Man’s Switch · {view.label}</>}
        action={<StatusBadge tone={view.tone}>{view.label}</StatusBadge>}
      />
      <CardContent className="space-y-3">
        {armed ? (
          <ul className="space-y-1.5 text-sm">
            {facts.map((fact) => (
              <li key={fact} className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                {fact}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {dms.status === "PAUSED"
              ? "Paused — no deadline runs and nothing can be released."
              : "Not set up — nothing can be released. Optional: choose what reaches your trusted contacts if your check-ins stop."}
          </p>
        )}
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/dead-man-switch" prefetch={false} />}
        >
          {armed ? "Open emergency plan" : "Set up"}
          <ArrowRight data-icon="inline-end" />
        </Button>
      </CardContent>
    </Card>
  );
}

function RecentActivityCard() {
  const activity = useActivity(20);
  return (
    <Card className="scroll-reveal glass lg:col-span-3">
      <PanelHeader
        icon={Activity}
        title="Recent activity"
        description="From your audit trail — action, resource, outcome"
        action={
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/activity" prefetch={false} />}
          >
            Audit Centre
            <ArrowRight data-icon="inline-end" />
          </Button>
        }
      />
      <CardContent>
        {activity.isPending ? (
          <SectionSkeleton rows={4} />
        ) : activity.isError ? (
          <p className="text-sm text-destructive">Recent activity could not be loaded.</p>
        ) : (
          <ActivityFeed items={activity.data?.items ?? []} limit={6} />
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Legacy Intelligence at a glance: counts of what the deterministic rules found,
 * each linking to the filtered view. Derived from the same loaded state as the
 * rest of the page — it adds no request and never blocks the greeting.
 */
function IntelligenceCard({ state }: { state: LegacyState | null }) {
  const open = state?.intelligence.open ?? [];
  const assetIds = new Set(
    open.flatMap((finding) =>
      finding.sourceRecords.filter((record) => record.kind === "asset").map((record) => record.id),
    ),
  );
  const rows = [
    {
      label: "Critical & important",
      value: open.filter((f) => f.severity === "CRITICAL" || f.severity === "IMPORTANT").length,
      href: "/intelligence",
    },
    {
      label: "Potential conflicts",
      value: open.filter((f) => f.type === "CONFLICT").length,
      href: "/intelligence?type=CONFLICT",
    },
    { label: "Assets needing attention", value: assetIds.size, href: "/assets?filter=attention" },
    {
      label: "Expiring or due",
      value: open.filter((f) => f.type === "EXPIRING").length,
      href: "/intelligence?type=EXPIRING",
    },
  ];
  return (
    <Card className="scroll-reveal glass">
      <PanelHeader
        icon={ScanSearch}
        title="Legacy Intelligence"
        description="System detected from your records"
        action={
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/intelligence" prefetch={false} />}
          >
            Open
          </Button>
        }
      />
      <CardContent>
        {!state ? (
          <SectionSkeleton rows={2} />
        ) : (
          <ul className="grid grid-cols-2 gap-2" aria-label="Legacy Intelligence summary">
            {rows.map((row) => (
              <li key={row.label}>
                <Link
                  href={row.href}
                  prefetch={false}
                  className="flex h-full flex-col gap-0.5 rounded-lg border border-border px-3 py-2 transition-colors outline-none hover:border-primary/30 hover:bg-primary/[0.04] focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span
                    className={cn(
                      "font-heading text-lg font-semibold tabular-nums",
                      row.value ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {row.value}
                  </span>
                  <span className="text-xs text-muted-foreground">{row.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function QuickActions({
  willLabel,
  checkInAvailable,
}: {
  willLabel: string;
  checkInAvailable: boolean;
}) {
  const checkInMutation = useCheckIn();
  const reverified = useReverifiedAction();
  const checkIn = async () => {
    try {
      // Check-in is step-up verified; this opens the prompt instead of failing.
      await reverified(() => checkInMutation.mutateAsync());
      toast.success("Check-in recorded — thank you");
    } catch (error) {
      if (isReverificationCancelled(error)) return;
      toast.error(error instanceof ApiError ? error.message : "Could not record the check-in.");
    }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
      <QuickAction
        icon={Upload}
        label="Upload document"
        description="Private, checked, versioned"
        href="/documents?upload=1"
      />
      <QuickAction
        icon={UserPlus}
        label="Add beneficiary"
        description="Invite someone you trust"
        href="/beneficiaries?new=1"
      />
      <QuickAction
        icon={ScrollText}
        label={willLabel}
        description="Guided, auto-saving plan"
        href="/legacy-plan/wizard"
      />
      <QuickAction
        icon={Coins}
        label="Add asset"
        description="Financial, physical or digital"
        href="/assets"
        accent="cyan"
      />
      <QuickAction
        icon={CheckCircle2}
        label="Check in"
        description={checkInAvailable ? "Confirm you are active" : "Switch not monitoring"}
        accent="success"
        disabled={!checkInAvailable || checkInMutation.isPending}
        onClick={() => void checkIn()}
      />
      <QuickAction
        icon={HeartHandshake}
        label="Record a life event"
        description="Marriage, child, property…"
        href="/life-events"
      />
    </div>
  );
}

/** AI entry point. Copilot answers are suggestions; the state above is verified. */
function CopilotCard({ state }: { state: LegacyState | null }) {
  const availability = useAIAvailability();
  const top = state?.open[0];
  return (
    <Card className="relative scroll-reveal-3d overflow-hidden py-0 border-gradient-ai">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(48% 58% at 100% 0%, color-mix(in oklch, var(--brand-purple) 14%, transparent), transparent 72%)",
        }}
      />
      <CardContent className="relative space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 font-heading text-[15px] font-semibold">
            <Sparkles className="size-4 text-brand-purple" aria-hidden />
            LegacyVault Copilot
          </p>
          {availability.data &&
            (availability.data.configured ? (
              <StatusBadge tone="ai">AI ready</StatusBadge>
            ) : (
              <StatusBadge tone="warning">AI not configured</StatusBadge>
            ))}
        </div>
        <p className="text-sm leading-6 text-muted-foreground">
          {top
            ? `Top of your list: “${top.title}”. Ask the Copilot to help you plan it and what comes after.`
            : "Ask the Copilot to explain a document, find gaps, or plan your next steps."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ai"
            size="sm"
            nativeButton={false}
            render={<Link href="/ai?mode=analyze" prefetch={false} />}
          >
            What am I missing?
          </Button>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/ai?mode=plan" prefetch={false} />}
          >
            Plan next steps
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          AI suggests — scores reflect live account state.
        </p>
      </CardContent>
    </Card>
  );
}
