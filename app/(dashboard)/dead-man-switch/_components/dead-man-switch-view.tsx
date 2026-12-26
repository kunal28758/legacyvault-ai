"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Gem,
  KeyRound,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  TimerReset,
  Upload,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";

const UploadDialog = dynamic(
  () => import("@/components/documents/upload-dialog").then((m) => m.UploadDialog),
  { ssr: false },
);
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { FormField } from "@/components/shared/form-field";
import {
  ScopePicker,
  describeScope,
  scopeSize,
  useScopeCatalog,
} from "@/components/security/scope-picker";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader, SectionHeading } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { Timeline } from "@/components/shared/timeline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  useCancelEscalation,
  useCheckIn,
  useConfigureDms,
  useDeadManSwitch,
  useDisableDms,
  usePauseDms,
  useResumeDms,
} from "@/hooks/use-dead-man-switch";
import { useBeneficiaries } from "@/hooks/use-beneficiaries";
import { useNow } from "@/hooks/use-now";
import { useSecurityStatus } from "@/hooks/use-profile";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import { ApiError } from "@/lib/client/api-client";
import { buildDmsScheduleIcs } from "@/lib/client/calendar";
import { downloadFile } from "@/lib/client/download";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  CHECK_IN_STATES,
  DMS_STAGES,
  dmsExplanation,
  dmsView,
  projectSchedule,
} from "@/lib/client/dms-presentation";
import type { DeadManSwitch, DmsEventType, DmsReleaseAccess } from "@/lib/types/dms";
import type { AccessScopeInput } from "@/lib/validators/dms.validators";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

const EMPTY_SCOPE: AccessScopeInput = {
  documents: [],
  assets: [],
  videos: [],
  planSections: [],
};

const DMS_DRAFT_STORAGE_KEY = "lv_dms_config_draft_v1";

interface DmsDraftPayload {
  inactivityPeriodDays: number;
  checkInFrequencyDays: number;
  escalationDelayHours: number;
  contactIds: string[];
  scope: AccessScopeInput;
}

function readDmsDraft(): DmsDraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DMS_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DmsDraftPayload>;
    if (
      typeof parsed.inactivityPeriodDays !== "number" ||
      typeof parsed.checkInFrequencyDays !== "number" ||
      typeof parsed.escalationDelayHours !== "number" ||
      !Array.isArray(parsed.contactIds) ||
      !parsed.scope
    ) {
      return null;
    }
    return {
      inactivityPeriodDays: parsed.inactivityPeriodDays,
      checkInFrequencyDays: parsed.checkInFrequencyDays,
      escalationDelayHours: parsed.escalationDelayHours,
      contactIds: parsed.contactIds.filter((id): id is string => typeof id === "string"),
      scope: parsed.scope,
    };
  } catch {
    return null;
  }
}

function saveDmsDraft(draft: DmsDraftPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DMS_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors in restricted browsing modes.
  }
}

function clearDmsDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DMS_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

const eventTone: Record<DmsEventType, "neutral" | "success" | "warning" | "danger" | "info"> = {
  CHECK_IN: "success",
  MISSED_CHECK_IN: "warning",
  ESCALATION_STEP: "danger",
  RECOVERY: "success",
  RELEASE: "danger",
  PAUSE: "info",
  RESUME: "success",
  CONFIG_CHANGE: "neutral",
};

const eventLabel: Record<DmsEventType, string> = {
  CHECK_IN: "Checked in",
  MISSED_CHECK_IN: "No check-in recorded",
  ESCALATION_STEP: "Escalation step",
  RECOVERY: "Recovered — release cancelled",
  RELEASE: "Release completed",
  PAUSE: "Paused",
  RESUME: "Resumed",
  CONFIG_CHANGE: "Configuration changed",
};

const CONTACT_STATUS: Record<
  DeadManSwitch["contacts"][number]["status"],
  { label: string; tone: StatusTone }
> = {
  ACTIVE: { label: "Active", tone: "success" },
  PENDING: { label: "Invited", tone: "info" },
  INACTIVE: { label: "Inactive — skipped at release", tone: "danger" },
};

/** What became of a warning email, in words (never colour alone). */
const WARNING_STATUS: Record<NonNullable<DeadManSwitch["latestWarning"]>["status"], string> = {
  PENDING: "waiting to be sent",
  SENT: "sent, delivery not yet confirmed",
  DELIVERED: "delivered",
  BOUNCED: "bounced",
  FAILED: "could not be sent",
};

function releaseLinkState(
  link: DmsReleaseAccess,
  now: number,
): { label: string; tone: StatusTone } {
  if (link.revokedAt) return { label: "Revoked", tone: "neutral" };
  if (Date.parse(link.expiresAt) <= now) return { label: "Expired", tone: "neutral" };
  if (link.verifiedAt) return { label: "Verified", tone: "success" };
  if (link.deliveredAt) return { label: "Sent — awaiting verification", tone: "warning" };
  return { label: "Being delivered", tone: "info" };
}

/**
 * Dead Man's Switch — the owner's emergency release workflow (FR-I001–I012).
 *
 * Every control asks the server for a transition; the state shown is whatever
 * came back. Reminders, grace period, contact notices and release are applied
 * by the scheduled scan, never by this page, and a verified check-in stops any
 * of them before release.
 */
export function DeadManSwitchView() {
  const router = useRouter();
  const switchQuery = useDeadManSwitch();
  const securityStatus = useSecurityStatus();
  const { user: clerkUser } = useUser();
  const checkInMutation = useCheckIn();
  const pauseMutation = usePauseDms();
  const resumeMutation = useResumeDms();
  const disableMutation = useDisableDms();
  const cancelMutation = useCancelEscalation();
  const now = useNow(30_000);
  const reduced = useReducedMotion();
  const reverified = useReverifiedAction();
  // The resources named by the scope, so the card can show names and not ids.
  // Nothing is fetched while the scope is empty.
  const scopeCatalog = useScopeCatalog(
    scopeSize(switchQuery.data?.releaseScope ?? EMPTY_SCOPE) > 0,
  );

  const [configOpen, setConfigOpen] = useState(() => readDmsDraft() !== null);
  const [configUploadOpen, setConfigUploadOpen] = useState(false);
  const [uploadedScopeDocs, setUploadedScopeDocs] = useState<string[]>([]);
  const [disableOpen, setDisableOpen] = useState(false);
  const [recoverOpen, setRecoverOpen] = useState(false);

  // Revalidate live MFA status whenever returning to this tab after setup.
  const refetchSecurityStatus = securityStatus.refetch;
  useEffect(() => {
    const revalidate = () => {
      if (document.visibilityState === "hidden") return;
      void refetchSecurityStatus();
    };
    window.addEventListener("focus", revalidate);
    return () => window.removeEventListener("focus", revalidate);
  }, [refetchSecurityStatus]);

  if (switchQuery.isPending) return <PageSkeleton stats={0} />;
  if (switchQuery.isError) {
    return (
      <div className="space-y-8">
        <PageHeader
          eyebrow="Protection"
          title="Dead Man’s Switch"
          description="Check-in release workflow. Warn, grace period, notify contacts — stop anytime with a check-in."
        />
        <ErrorState
          title="Could not load Dead Man’s Switch"
          description="We will not display a disabled state while the server status is unavailable."
          onRetry={() => void switchQuery.refetch()}
        />
      </div>
    );
  }

  const mfaKnown = securityStatus.isSuccess || clerkUser !== undefined;
  const mfaEnrolled = securityStatus.isSuccess
    ? securityStatus.data.mfaEnrolled
    : Boolean(clerkUser?.twoFactorEnabled);
  const authProviderUnavailable =
    securityStatus.error instanceof ApiError && securityStatus.error.isAuthProviderUnavailable;
  const recoveryHoldUntil = securityStatus.data?.recoveryHoldUntil ?? null;

  // Never configured: an empty switch renders the same page in its disabled state.
  const dms: DeadManSwitch = switchQuery.data ?? {
    id: "",
    status: "INACTIVE",
    inactivityPeriodDays: 90,
    checkInFrequencyDays: 30,
    escalationDelayHours: 24,
    escalationSteps: 2,
    lastCheckInAt: null,
    nextCheckInAt: null,
    currentEscalationStep: 0,
    pausedAt: null,
    releaseScope: EMPTY_SCOPE,
    unavailableScopeItems: 0,
    contacts: [],
    releaseAccess: [],
    releaseHold: null,
    latestWarning: null,
    events: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const view = dmsView(dms.status);
  const held = dms.releaseHold !== null;
  const canCheckIn = CHECK_IN_STATES.includes(dms.status);
  const pendingRelease = dms.status === "ESCALATING" || dms.status === "RELEASING";
  const monitoring = dms.status !== "INACTIVE" && dms.status !== "PAUSED";
  const contacts = dms.contacts;
  const scope = dms.releaseScope;
  const scopeNames = describeScope(scope, scopeCatalog);
  const schedule = projectSchedule(dms, now);
  const dueMs = dms.nextCheckInAt ? Date.parse(dms.nextCheckInAt) - now : null;
  const windowMs = dms.checkInFrequencyDays * 86_400_000;
  const windowPct = dueMs === null ? 0 : Math.max(0, Math.min(100, 100 - (dueMs / windowMs) * 100));

  // Check-in, recovery and disabling are step-up verified; the gate is a no-op
  // for the actions that are not.
  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await reverified(action);
      toast.success(success);
    } catch (error) {
      if (isReverificationCancelled(error)) return;
      if (error instanceof ApiError && error.isMfaSetupRequired) {
        toast.error(error.message, {
          action: {
            label: "Enable 2FA",
            onClick: () => router.push("/settings?tab=security&returnTo=/dead-man-switch"),
          },
        });
        return;
      }
      toast.error(error instanceof ApiError ? error.message : "That change was not applied.");
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Protection"
        title="Dead Man’s Switch"
        description="Check-in release workflow. Warn, grace period, notify contacts — stop anytime with a check-in."
        actions={
          <>
            {dms.status !== "INACTIVE" && (
              <Button
                variant="outline"
                onClick={() => {
                  const ics = buildDmsScheduleIcs(dms, now);
                  if (!ics) {
                    toast.error("No upcoming check-in date is scheduled yet.");
                    return;
                  }
                  downloadFile(
                    new Blob([ics], { type: "text/calendar;charset=utf-8" }),
                    "legacyvault-dms-schedule.ics",
                  );
                  toast.success("Calendar schedule (.ics) downloaded");
                }}
              >
                <CalendarPlus data-icon="inline-start" />
                Sync calendar (.ics)
              </Button>
            )}
            <Button variant="outline" onClick={() => setConfigOpen(true)}>
              <Settings2 data-icon="inline-start" />
              {dms.status === "INACTIVE" ? "Enable" : "Configure"}
            </Button>
            <Button
              variant="success"
              disabled={!canCheckIn || checkInMutation.isPending}
              onClick={() =>
                void run(
                  () => checkInMutation.mutateAsync(),
                  pendingRelease
                    ? "Checked in — the pending release is cancelled"
                    : "Check-in recorded — thank you",
                )
              }
            >
              <CheckCircle2 data-icon="inline-start" />
              Check in
            </Button>
          </>
        }
      />

      {/* MFA enforcement & compatibility notices */}
      {authProviderUnavailable && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            <div>
              <p className="font-medium text-foreground">
                Authentication provider status unavailable
              </p>
              <p className="text-xs text-muted-foreground">
                Switch controls stay paused until 2FA status reloads. Your schedule is unchanged.
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => void securityStatus.refetch()}>
            <RefreshCw className="size-3.5" data-icon="inline-start" />
            Retry
          </Button>
        </div>
      )}

      {mfaKnown && !mfaEnrolled && (
        <div
          role="region"
          aria-label="Two-factor authentication requirement"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-warning/40 bg-warning/10 p-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            <div className="space-y-1">
              <p className="text-sm font-medium">
                {dms.status === "INACTIVE"
                  ? "Enable two-factor authentication before activating your Dead Man's Switch"
                  : "Action required: enable two-factor authentication for full Dead Man's Switch control"}
              </p>
              <p className="text-xs text-muted-foreground">
                {dms.status === "INACTIVE"
                  ? "Adds strong protection against unauthorized changes."
                  : "Existing switch stays active; edits, pausing, and cancellation require 2FA."}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            nativeButton={false}
            render={<Link href="/settings?tab=security&returnTo=/dead-man-switch" />}
          >
            Set up two-factor authentication
          </Button>
        </div>
      )}

      {recoveryHoldUntil && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-info/40 bg-info/10 p-4 text-sm"
        >
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
          <div>
            <p className="font-medium">Recovery protective hold active</p>
            <p className="text-xs text-muted-foreground">
              Release transitions are held until{" "}
              <strong className="font-medium text-foreground">
                {new Date(recoveryHoldUntil).toLocaleString()}
              </strong>{" "}
              following verified account recovery. Re-enroll two-factor authentication and check in
              to resume normal protection.
            </p>
          </div>
        </div>
      )}

      {/* State machine */}
      <Card className="glass-highlight relative overflow-hidden glass-strong">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              view.tone === "success"
                ? "radial-gradient(45% 65% at 0% 0%, color-mix(in oklch, var(--success) 12%, transparent), transparent 72%)"
                : view.tone === "danger"
                  ? "radial-gradient(45% 65% at 0% 0%, color-mix(in oklch, var(--destructive) 12%, transparent), transparent 72%)"
                  : view.tone === "warning"
                    ? "radial-gradient(45% 65% at 0% 0%, color-mix(in oklch, var(--warning) 10%, transparent), transparent 72%)"
                    : "radial-gradient(45% 65% at 0% 0%, color-mix(in oklch, var(--primary) 8%, transparent), transparent 72%)",
          }}
        />
        <CardHeader className="relative flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="flex min-w-0 items-center gap-4">
            <span
              className={cn(
                "icon-tile size-14 shrink-0 rounded-2xl",
                view.tone === "success"
                  ? "text-success shadow-glow-success"
                  : view.tone === "danger"
                    ? "text-destructive"
                    : view.tone === "warning"
                      ? "text-warning"
                      : "text-muted-foreground",
              )}
            >
              <TimerReset className="size-7" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                Current state
              </p>
              <CardTitle
                className="font-heading text-2xl font-semibold tracking-tight"
                data-testid="dms-state"
              >
                {view.label}
              </CardTitle>
              <p className="text-sm text-muted-foreground">{dmsExplanation(dms.status)}</p>
            </div>
          </div>
          <StatusBadge
            tone={view.tone}
            pulse={view.tone === "success"}
            className="h-7 px-3 text-sm"
          >
            {view.label}
          </StatusBadge>
        </CardHeader>
        <CardContent className="relative space-y-6">
          <ol
            className="relative grid grid-cols-3 gap-y-6 sm:grid-cols-6 sm:gap-y-0"
            aria-label="Escalation stages"
          >
            <span
              aria-hidden
              className="absolute top-4 right-[8%] left-[8%] hidden h-0.5 bg-border sm:block"
            />
            {DMS_STAGES.map((stage, index) => {
              const state =
                view.stageIndex === -1
                  ? "off"
                  : index < view.stageIndex
                    ? "past"
                    : index === view.stageIndex
                      ? "current"
                      : "future";
              return (
                <li
                  key={stage.status}
                  className="relative flex flex-col items-center gap-2 text-center"
                  aria-current={state === "current" ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "relative z-10 flex size-8 items-center justify-center rounded-full border-2 text-xs font-semibold transition-colors motion-reduce:transition-none",
                      reduced ? "duration-0" : "duration-200",
                      state === "current" &&
                        (index >= 3
                          ? "border-destructive bg-destructive/15 text-destructive shadow-[0_0_24px_-6px_var(--destructive)]"
                          : index >= 1
                            ? "border-warning bg-warning/15 text-warning"
                            : "border-success bg-success/15 text-success shadow-[0_0_24px_-6px_var(--success)]"),
                      state === "past" &&
                        "border-muted-foreground/40 bg-muted text-muted-foreground",
                      (state === "future" || state === "off") &&
                        "border-border bg-card text-muted-foreground",
                    )}
                  >
                    {state === "past" ? <CheckCircle2 className="size-4" aria-hidden /> : index + 1}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-medium",
                      state === "current" ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {stage.label}
                  </span>
                  <span className="hidden text-[11px] leading-tight text-muted-foreground lg:block">
                    {stage.description}
                  </span>
                  {state === "current" && (
                    <span className="rounded-full bg-foreground/10 px-1.5 text-[10px] font-semibold tracking-wide text-foreground uppercase">
                      Now
                    </span>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border/70 bg-surface/40 p-4">
              <p className="text-xs text-muted-foreground">Last check-in</p>
              <p className="mt-1 font-medium">
                {dms.lastCheckInAt
                  ? formatRelative(dms.lastCheckInAt, Math.max(now, Date.parse(dms.lastCheckInAt)))
                  : "Never"}
              </p>
              <p className="text-xs text-muted-foreground">{formatDateTime(dms.lastCheckInAt)}</p>
            </div>
            <div className="rounded-xl border border-border/70 bg-surface/40 p-4">
              <p className="text-xs text-muted-foreground">
                {dms.status === "ACTIVE" ? "Next check-in" : "Next scheduled step"}
              </p>
              <p className="mt-1 font-medium">
                {dms.nextCheckInAt && monitoring && dms.status !== "RELEASED"
                  ? formatRelative(dms.nextCheckInAt, now)
                  : "—"}
              </p>
              {dms.status === "ACTIVE" && dms.nextCheckInAt && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className={cn(
                      "h-full rounded-full",
                      windowPct > 85 ? "bg-warning" : "bg-primary",
                    )}
                    style={{ width: `${windowPct}%` }}
                  />
                </div>
              )}
            </div>
            <div className="rounded-xl border border-border/70 bg-surface/40 p-4">
              <p className="text-xs text-muted-foreground">Inactivity threshold</p>
              <p className="mt-1 font-medium">{dms.inactivityPeriodDays} days</p>
              <p className="text-xs text-muted-foreground">
                Check in every {dms.checkInFrequencyDays} days
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-surface/40 p-4">
              <p className="text-xs text-muted-foreground">Grace period</p>
              <p className="mt-1 font-medium">{dms.escalationDelayHours} hours</p>
              <p className="text-xs text-muted-foreground">
                Then {dms.escalationSteps} × {dms.escalationDelayHours} h before release
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dms.status === "PAUSED" ? (
              <Button
                variant="outline"
                onClick={() => void run(() => resumeMutation.mutateAsync(), "Monitoring resumed")}
              >
                <Play data-icon="inline-start" />
                Resume
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled={dms.status !== "ACTIVE"}
                onClick={() => void run(() => pauseMutation.mutateAsync(), "Monitoring paused")}
              >
                <Pause data-icon="inline-start" />
                Pause
              </Button>
            )}
            {dms.status === "RELEASED" && (
              <Button
                variant="outline"
                className="border-warning/40 text-warning"
                onClick={() => setRecoverOpen(true)}
              >
                <RotateCcw data-icon="inline-start" />
                Recover and revoke access
              </Button>
            )}
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={dms.status === "INACTIVE"}
              onClick={() => setDisableOpen(true)}
            >
              <Power data-icon="inline-start" />
              Disable
            </Button>
            <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />
            <span className="text-xs text-muted-foreground">
              {dms.status === "ACTIVE"
                ? "Pausing stops the clock while you are away for a known reason."
                : "Reminders, contact notices and release are applied by the scheduled check."}
            </span>
          </div>
          {pendingRelease && !held && (
            <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              Nothing has been released. Check in now to cancel the pending release.
            </p>
          )}
          {held && dms.releaseHold && (
            <div
              role="status"
              data-testid="dms-release-held"
              className="space-y-1.5 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2.5 text-sm"
            >
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                Release on hold: nothing has been released.
              </p>
              <p className="text-muted-foreground">
                No warning email was confirmed delivered yet, so release is held. Check in to
                cancel.
              </p>
              <dl className="grid gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
                <div>
                  <dt className="inline">Held since </dt>
                  <dd className="inline text-foreground">
                    {formatDateTime(dms.releaseHold.since)}
                  </dd>
                </div>
                <div>
                  <dt className="inline">Last checked </dt>
                  <dd className="inline text-foreground">
                    {formatDateTime(dms.releaseHold.lastCheckedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="inline">Latest warning </dt>
                  <dd className="inline text-foreground">
                    {dms.latestWarning
                      ? `${WARNING_STATUS[dms.latestWarning.status]} \u00b7 ${formatDateTime(dms.latestWarning.createdAt)}`
                      : "none sent yet"}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">The next check runs within the hour.</p>
            </div>
          )}
          {dms.status === "RELEASED" && (
            <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              Release completed. What a contact already opened cannot be taken back, but recovering
              revokes every release link at once.
            </p>
          )}
        </CardContent>
      </Card>

      {schedule.length > 0 && (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-base">If you stop checking in</CardTitle>
            <p className="text-sm text-muted-foreground">
              Earliest timeline (checked hourly). Release waits for a delivered warning email.
            </p>
          </CardHeader>
          <CardContent>
            <ol
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              aria-label="Projected schedule"
            >
              {schedule.map((step) => (
                <li
                  key={step.id}
                  className={cn(
                    "rounded-xl border p-4",
                    step.reached
                      ? "border-border/60 bg-muted/30"
                      : "border-border/70 bg-surface/40",
                  )}
                >
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {step.reached ? (
                      <CheckCircle2 className="size-4 text-muted-foreground" aria-hidden />
                    ) : (
                      <Circle className="size-4 text-primary" aria-hidden />
                    )}
                    {step.label}
                    {step.reached && <span className="sr-only">(reached)</span>}
                  </p>
                  <p className="mt-1 text-sm tabular-nums">
                    {step.at ? formatDateTime(step.at) : step.reached ? "Reached" : "—"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{step.detail}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="glass">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base">Trusted contacts</CardTitle>
              <p className="text-sm text-muted-foreground">
                Notified if release starts. Access requires email OTP.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setConfigOpen(true)}>
              Edit
            </Button>
          </CardHeader>
          <CardContent>
            {contacts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                No trusted contacts selected.
              </p>
            ) : (
              <ol className="space-y-2">
                {contacts.map((contact, index) => (
                  <li
                    key={contact.beneficiaryId}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2.5"
                  >
                    <span className="flex size-7 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary ring-1 ring-primary/25">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{contact.beneficiaryName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        Notified in position {contact.notifyOrder}
                      </p>
                    </div>
                    <StatusBadge tone={CONTACT_STATUS[contact.status].tone}>
                      {CONTACT_STATUS[contact.status].label}
                    </StatusBadge>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-base">Release scope</CardTitle>
            <p className="text-sm text-muted-foreground">
              Only these selected items can be released.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {dms.unavailableScopeItems > 0 && (
              <p
                role="status"
                className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-sm"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                {dms.unavailableScopeItems === 1
                  ? "1 selected item no longer exists and will be skipped."
                  : `${dms.unavailableScopeItems} selected items no longer exist and will be skipped.`}{" "}
                Review the scope.
              </p>
            )}
            {[
              {
                icon: FileText,
                label: "Documents",
                items: scopeNames.documents,
                href: "/documents",
              },
              { icon: Gem, label: "Assets", items: scopeNames.assets, href: "/assets" },
              { icon: Video, label: "Videos", items: scopeNames.videos, href: "/video-legacy" },
              {
                icon: ScrollText,
                label: "Plan sections",
                items: scopeNames.planSections,
                href: "/legacy-plan",
              },
            ].map(({ icon: Icon, label, items, href }) => (
              <div
                key={label}
                className="flex items-start gap-3 rounded-lg border border-border px-3 py-2.5"
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {label} <span className="text-muted-foreground">· {items.length}</span>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {items.length ? items.join(", ") : "None selected"}
                  </p>
                </div>
                <Link href={href} className="text-xs text-primary hover:underline">
                  Manage
                </Link>
              </div>
            ))}
            <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
              Links are hashed, expire in 30 days, and require OTP. Credentials are never released.
            </p>
          </CardContent>
        </Card>
      </div>

      {dms.releaseAccess.length > 0 && (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4 text-primary" aria-hidden />
              Release access
            </CardTitle>
            <p className="text-sm text-muted-foreground">Issued release links and their status.</p>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {dms.releaseAccess.map((link) => {
                const state = releaseLinkState(link, now);
                return (
                  <li
                    key={link.tokenId}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2.5"
                  >
                    <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{link.beneficiaryName}</p>
                      <p className="text-xs text-muted-foreground">
                        Issued {formatDateTime(link.issuedAt)}
                        {link.revokedAt
                          ? ` · revoked ${formatDateTime(link.revokedAt)}`
                          : ` · expires ${formatDateTime(link.expiresAt)}`}
                      </p>
                    </div>
                    <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="space-y-4">
        <SectionHeading
          title="Activity"
          description="Every transition is recorded with its previous and new state."
        />
        {dms.events.length === 0 ? (
          <EmptyState
            compact
            icon={TimerReset}
            title="No switch activity yet"
            description="Check-ins, reminders, and state changes appear here."
          />
        ) : (
          <Card className="glass">
            <CardContent className="p-5">
              <Timeline
                items={dms.events.slice(0, 12).map((event) => ({
                  id: event.id,
                  title: eventLabel[event.eventType],
                  description: `${event.previousState.replace(/_/g, " ").toLowerCase()} → ${event.newState.replace(/_/g, " ").toLowerCase()}`,
                  timestamp: event.createdAt,
                  tone: eventTone[event.eventType],
                  icon:
                    event.eventType === "CHECK_IN"
                      ? CheckCircle2
                      : event.eventType === "MISSED_CHECK_IN"
                        ? Clock
                        : undefined,
                }))}
              />
            </CardContent>
          </Card>
        )}
      </div>

      {/* Configure sheet */}
      <Sheet
        open={configOpen}
        onOpenChange={(open) => {
          if (!open) setUploadedScopeDocs([]);
          setConfigOpen(open);
        }}
      >
        <SheetContent className="w-full overflow-y-auto glass-strong sm:max-w-md">
          <DmsConfigForm
            mfaEnrolled={mfaEnrolled}
            authProviderUnavailable={authProviderUnavailable}
            uploadedDocIds={uploadedScopeDocs}
            onOpenUpload={() => setConfigUploadOpen(true)}
            onRemoveUploadedDoc={(id) =>
              setUploadedScopeDocs((current) => current.filter((docId) => docId !== id))
            }
            onSetupMfa={(draft) => {
              saveDmsDraft(draft);
              router.push("/settings?tab=security&returnTo=/dead-man-switch");
            }}
            onClose={() => {
              setUploadedScopeDocs([]);
              setConfigOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>

      {configUploadOpen && (
        <UploadDialog
          kind="document"
          open={configUploadOpen}
          onOpenChange={setConfigUploadOpen}
          title="Upload a document for release"
          description="Uploaded privately and added to this release scope. Save to confirm."
          onUploaded={(outcome) => {
            const documentId = outcome.documentId;
            if (!documentId) return;
            setUploadedScopeDocs((current) =>
              current.includes(documentId) ? current : [...current, documentId],
            );
          }}
        />
      )}

      <ConfirmDialog
        open={disableOpen}
        onOpenChange={setDisableOpen}
        title="Disable the Dead Man’s Switch?"
        description="Monitoring stops and active release links are revoked until you re-enable."
        confirmLabel="Disable switch"
        variant="destructive"
        requiresReverification
        onConfirm={() => run(() => disableMutation.mutateAsync(), "Dead Man’s Switch disabled")}
      />
      <ConfirmDialog
        open={recoverOpen}
        onOpenChange={setRecoverOpen}
        title="Recover and revoke release access?"
        description="Resets to Active and revokes current release links immediately."
        confirmLabel="Recover now"
        requiresReverification
        onConfirm={() =>
          run(() => cancelMutation.mutateAsync(), "Recovered — release links revoked")
        }
      />
    </div>
  );
}

/** Mounted with the sheet, so the form seeds from the saved draft or current configuration. */
function DmsConfigForm({
  mfaEnrolled,
  authProviderUnavailable,
  uploadedDocIds,
  onOpenUpload,
  onRemoveUploadedDoc,
  onSetupMfa,
  onClose,
}: {
  mfaEnrolled: boolean;
  authProviderUnavailable: boolean;
  uploadedDocIds: string[];
  onOpenUpload: () => void;
  onRemoveUploadedDoc: (id: string) => void;
  onSetupMfa: (draft: DmsDraftPayload) => void;
  onClose: () => void;
}) {
  const switchQuery = useDeadManSwitch();
  const beneficiariesQuery = useBeneficiaries();
  const configure = useConfigureDms();
  const reverified = useReverifiedAction();
  const now = useNow(60_000);

  const dms = switchQuery.data;
  const status = dms?.status ?? "INACTIVE";
  const beneficiaries = beneficiariesQuery.data?.items ?? [];
  const [savedDraft] = useState<DmsDraftPayload | null>(() => readDmsDraft());
  const [form, setForm] = useState({
    inactivityPeriodDays: savedDraft?.inactivityPeriodDays ?? dms?.inactivityPeriodDays ?? 90,
    checkInFrequencyDays: savedDraft?.checkInFrequencyDays ?? dms?.checkInFrequencyDays ?? 30,
    escalationDelayHours: savedDraft?.escalationDelayHours ?? dms?.escalationDelayHours ?? 24,
    contactIds:
      savedDraft?.contactIds ?? (dms?.contacts ?? []).map((contact) => contact.beneficiaryId),
  });
  // A release must name something, so the scope is chosen here rather than
  // being carried over empty — `lv_validate_scope()` refuses an empty one.
  const [scope, setScope] = useState<AccessScopeInput>(
    savedDraft?.scope ?? dms?.releaseScope ?? EMPTY_SCOPE,
  );
  const effectiveScope: AccessScopeInput = {
    ...scope,
    documents: [...new Set([...scope.documents, ...uploadedDocIds])],
  };
  const [submitError, setSubmitError] = useState<string | null>(null);
  const catalog = useScopeCatalog(true);

  const intervalError =
    !Number.isInteger(form.checkInFrequencyDays) ||
    form.checkInFrequencyDays < 1 ||
    form.checkInFrequencyDays > 90
      ? "Enter a whole number between 1 and 90 days."
      : undefined;
  const thresholdError =
    !Number.isInteger(form.inactivityPeriodDays) ||
    form.inactivityPeriodDays < 7 ||
    form.inactivityPeriodDays > 365
      ? "Enter a whole number between 7 and 365 days."
      : undefined;
  const delayError =
    !Number.isInteger(form.escalationDelayHours) ||
    form.escalationDelayHours < 1 ||
    form.escalationDelayHours > 168
      ? "Enter a whole number between 1 and 168 hours."
      : undefined;
  const windowError =
    intervalError ??
    (form.checkInFrequencyDays >= form.inactivityPeriodDays
      ? "Must be shorter than the inactivity threshold, so there is time to warn you."
      : undefined);
  const hasRangeError = Boolean(windowError || thresholdError || delayError);
  const eligibleBeneficiaries = beneficiaries.filter((b) => b.status !== "INACTIVE");
  const incomplete = form.contactIds.length === 0 || scopeSize(effectiveScope) === 0;
  // What would happen if the owner stopped checking in right after saving.
  const preview = projectSchedule(
    {
      status: "ACTIVE",
      lastCheckInAt: new Date(now).toISOString(),
      nextCheckInAt: null,
      checkInFrequencyDays: form.checkInFrequencyDays,
      inactivityPeriodDays: form.inactivityPeriodDays,
      escalationDelayHours: form.escalationDelayHours,
      escalationSteps: dms?.escalationSteps ?? 2,
      currentEscalationStep: 0,
    },
    now,
  );

  return (
    <>
      <SheetHeader className="pr-10">
        <SheetTitle>
          {status === "INACTIVE" ? "Enable the Dead Man’s Switch" : "Configure the switch"}
        </SheetTitle>
        <SheetDescription>
          Schedule, contacts, and release scope. Re-verification required to save.
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 px-4">
        {!mfaEnrolled && (
          <div
            role="alert"
            className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs"
          >
            <p className="font-medium text-foreground">
              Two-factor authentication is required before saving
            </p>
            <p className="text-muted-foreground">
              Turn on 2FA to activate the switch. Your draft below is saved while you set it up.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() =>
                onSetupMfa({
                  inactivityPeriodDays: form.inactivityPeriodDays,
                  checkInFrequencyDays: form.checkInFrequencyDays,
                  escalationDelayHours: form.escalationDelayHours,
                  contactIds: form.contactIds,
                  scope: effectiveScope,
                })
              }
            >
              Save draft &amp; set up 2FA
            </Button>
          </div>
        )}
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
          >
            {submitError}
          </div>
        )}
        <FormField
          label="Check-in interval (days)"
          hint="1–90. How often you confirm you are active."
          error={windowError}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              min={1}
              max={90}
              value={form.checkInFrequencyDays}
              onChange={(e) => setForm({ ...form, checkInFrequencyDays: Number(e.target.value) })}
            />
          )}
        </FormField>
        <FormField
          label="Inactivity threshold (days)"
          hint="7–365 days before grace period starts (must exceed check-in interval)."
          error={thresholdError}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              min={7}
              max={365}
              value={form.inactivityPeriodDays}
              onChange={(e) => setForm({ ...form, inactivityPeriodDays: Number(e.target.value) })}
            />
          )}
        </FormField>
        <FormField
          label="Grace period (hours)"
          hint="1–168. Also the wait between each later step."
          error={delayError}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              min={1}
              max={168}
              value={form.escalationDelayHours}
              onChange={(e) => setForm({ ...form, escalationDelayHours: Number(e.target.value) })}
            />
          )}
        </FormField>
        {!hasRangeError && preview.length > 0 && (
          <div className="rounded-lg border border-border/70 bg-surface/40 p-3 text-xs">
            <p className="font-medium text-foreground">If you stopped checking in today</p>
            <ul className="mt-1.5 space-y-1 text-muted-foreground">
              {preview.map((step) => (
                <li key={step.id} className="flex justify-between gap-3">
                  <span>{step.label}</span>
                  <span className="tabular-nums">{step.at ? formatDateTime(step.at) : "—"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Trusted contacts</legend>
          <p className="text-xs text-muted-foreground">
            Pick at least one beneficiary to receive release alerts.
          </p>
          {eligibleBeneficiaries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
              No eligible beneficiaries yet.{" "}
              <Link href="/beneficiaries" className="font-medium text-primary hover:underline">
                Add a beneficiary first
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-2">
              {eligibleBeneficiaries.map((b) => (
                <li key={b.id}>
                  <Label className="flex items-center gap-3 rounded-lg border border-border p-3 font-normal">
                    <Checkbox
                      checked={form.contactIds.includes(b.id)}
                      onCheckedChange={(v) =>
                        setForm({
                          ...form,
                          contactIds: v
                            ? [...form.contactIds, b.id]
                            : form.contactIds.filter((id) => id !== b.id),
                        })
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{b.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {b.relationship} · {b.email}
                      </span>
                    </span>
                  </Label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2.5">
          <p className="text-xs text-muted-foreground">
            Need a document for release? Upload it here.
          </p>
          <Button size="sm" variant="outline" onClick={onOpenUpload}>
            <Upload data-icon="inline-start" />
            Upload document
          </Button>
        </div>
        <ScopePicker
          grant="DMS_RELEASE"
          value={effectiveScope}
          onChange={(next) => {
            for (const id of uploadedDocIds) {
              if (!next.documents.includes(id)) onRemoveUploadedDoc(id);
            }
            setScope(next);
          }}
          catalog={catalog}
        />
      </div>
      <SheetFooter className="flex-col items-stretch gap-2 border-t border-border sm:flex-row sm:items-center sm:justify-end">
        {incomplete ? (
          <p className="flex-1 text-xs text-muted-foreground">
            Choose at least one trusted contact and at least one thing to release.
          </p>
        ) : null}
        <Button
          variant="outline"
          onClick={() => {
            clearDmsDraft();
            onClose();
          }}
        >
          Cancel
        </Button>
        <Button
          disabled={
            configure.isPending ||
            incomplete ||
            hasRangeError ||
            !mfaEnrolled ||
            authProviderUnavailable
          }
          onClick={() => {
            void (async () => {
              setSubmitError(null);
              try {
                await reverified(() =>
                  configure.mutateAsync({
                    inactivityPeriodDays: form.inactivityPeriodDays,
                    checkInFrequencyDays: form.checkInFrequencyDays,
                    escalationDelayHours: form.escalationDelayHours,
                    contactBeneficiaryIds: form.contactIds,
                    releaseScope: effectiveScope,
                  }),
                );
                clearDmsDraft();
                toast.success(
                  status === "INACTIVE" ? "Dead Man’s Switch enabled" : "Configuration saved",
                );
                onClose();
              } catch (error) {
                if (isReverificationCancelled(error)) return;
                if (error instanceof ApiError && error.isMfaSetupRequired) {
                  setSubmitError(error.message);
                  onSetupMfa({
                    inactivityPeriodDays: form.inactivityPeriodDays,
                    checkInFrequencyDays: form.checkInFrequencyDays,
                    escalationDelayHours: form.escalationDelayHours,
                    contactIds: form.contactIds,
                    scope: effectiveScope,
                  });
                  return;
                }
                const message =
                  error instanceof ApiError ? error.message : "Could not save this configuration.";
                setSubmitError(message);
                toast.error(message);
              }
            })();
          }}
        >
          {status === "INACTIVE" ? "Enable switch" : "Save"}
        </Button>
      </SheetFooter>
    </>
  );
}
