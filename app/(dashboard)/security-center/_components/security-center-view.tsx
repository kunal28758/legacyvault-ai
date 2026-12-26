"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  Monitor,
  ScrollText,
  ShieldCheck,
  Siren,
  Smartphone,
  TimerReset,
  Users,
  Activity as ActivityIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ActivityFeed } from "@/components/shared/activity-feed";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader, SectionHeading } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { ProgressRing } from "@/components/shared/progress-card";
import { AccessOverview, AuthenticationCard } from "@/components/security/access-overview";
import { LiveAccessLinks } from "@/components/security/live-access-links";
import { SecurityCard } from "@/components/security/security-card";
import { StaggerGrid, StaggerItem } from "@/components/shared/page-transition";
import { StatusBadge } from "@/components/shared/status-badge";
import { Tilt3DCard } from "@/components/shared/tilt-3d-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession, useUser } from "@clerk/nextjs";

import { useActivity } from "@/hooks/use-activity";
import { useBeneficiaries } from "@/hooks/use-beneficiaries";
import { useClerkSessions } from "@/hooks/use-clerk-sessions";
import { useDeadManSwitch } from "@/hooks/use-dead-man-switch";
import { useEmergencyAccess } from "@/hooks/use-emergency-access";
import { useLegacyPlanOverview } from "@/hooks/use-legacy-plan";
import { useLegacyState } from "@/hooks/use-legacy-snapshot";
import { useNow } from "@/hooks/use-now";
import { useProfile } from "@/hooks/use-profile";
import {
  countEncryptedFields,
  securityBand,
  securityChecks,
  securityScore,
} from "@/lib/client/security-checks";
import { formatRelative } from "@/lib/format";

/** Sessions listed before "Show all" — long-lived accounts can have dozens. */
const SESSIONS_SHOWN = 6;

const icons = {
  mfa: Fingerprint,
  dms: TimerReset,
  email: MailCheck,
  recovery: Mail,
  emergency: Siren,
  beneficiaries: Users,
  plan: ScrollText,
  encryption: Lock,
} as const;

/**
 * Security Centre.
 *
 * Every control is evaluated from real state — Clerk for the account factors,
 * the API for beneficiaries, the plan, the switch and emergency access — and
 * the event list is the caller's own append-only audit trail.
 */
export function SecurityCenterView() {
  const now = useNow();
  const profile = useProfile();
  const beneficiaries = useBeneficiaries();
  const plan = useLegacyPlanOverview();
  const dms = useDeadManSwitch();
  const emergency = useEmergencyAccess();
  const activity = useActivity(50);
  const clerkSessions = useClerkSessions();
  const legacy = useLegacyState();
  const [showAllSessions, setShowAllSessions] = useState(false);
  const { session } = useSession();
  const { user: clerkUser, isLoaded: clerkLoaded } = useUser();
  const currentSessionId = session?.id ?? null;
  const primaryEmail = clerkUser?.primaryEmailAddress;
  const liveEmailVerified =
    clerkLoaded && primaryEmail
      ? primaryEmail.verification?.status === "verified"
      : (profile.data?.emailVerified ?? false);
  const liveEmailAddress =
    (clerkLoaded && primaryEmail?.emailAddress) || profile.data?.email || null;
  const liveEmailMethod =
    clerkLoaded && primaryEmail?.verification?.status === "verified"
      ? primaryEmail.verification.strategy
      : null;
  // This device first, then most recently active.
  const sessions = [...clerkSessions.sessions].sort(
    (a, b) =>
      Number(b.id === currentSessionId) - Number(a.id === currentSessionId) ||
      new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime(),
  );

  if (profile.isPending || (legacy.isPending && !legacy.state)) return <PageSkeleton stats={0} />;
  if (profile.isError || legacy.isError) {
    return (
      <div className="space-y-8">
        <PageHeader
          eyebrow="Protection"
          title="Security Centre"
          description="Overview of your account, data, and release safeguards."
        />
        <ErrorState
          title="Could not load your security posture"
          description="We stopped before calculating a score from incomplete data."
          onRetry={() => {
            void profile.refetch();
            void legacy.refetch();
          }}
        />
      </div>
    );
  }

  const beneficiaryItems = beneficiaries.data?.items ?? [];
  const checks = securityChecks({
    mfaEnabled: profile.data?.mfaEnabled ?? false,
    emailVerified: liveEmailVerified,
    emailAddress: liveEmailAddress,
    emailVerificationMethod: liveEmailMethod,
    alternateEmail: profile.data?.alternateEmail ?? null,
    beneficiaryCount: beneficiaryItems.length,
    activeBeneficiaryCount: beneficiaryItems.filter((b) => b.status === "ACTIVE").length,
    pendingBeneficiaryCount: beneficiaryItems.filter((b) => b.status === "PENDING").length,
    planFinalized:
      Boolean(legacy.state?.snapshot.plan.finalized) || (plan.data?.versions.length ?? 0) > 0,
    planHasDraft: Boolean(
      legacy.state?.snapshot.plan.exists && !legacy.state.snapshot.plan.finalized,
    ),
    deadManSwitch: dms.data ?? legacy.state?.records.dms ?? null,
    emergencyContactCount: emergency.data?.contacts.length ?? 0,
    encryptedFieldCount: countEncryptedFields({
      hasIdentificationDetails: Boolean(profile.data?.hasIdentificationDetails),
      assets: legacy.state?.records.assets ?? [],
      documents: legacy.state?.records.documents ?? [],
    }),
  });
  const score = securityScore(checks);
  const band = securityBand(score, checks);
  const recommendations = checks
    .filter((c) => c.status !== "good")
    .sort((a, b) => b.weight - b.earned - (a.weight - a.earned));
  const securityEvents = (activity.data?.items ?? []).filter((entry) =>
    /^(auth|session|access|ea|dms|user)\.|credential|sensitive/.test(entry.action),
  );

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Protection"
        title="Security Centre"
        description="Overview of your account, data, and release safeguards."
        actions={
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/settings?tab=security" />}
          >
            <KeyRound data-icon="inline-start" />
            Account security settings
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Tilt3DCard maxTilt={5} className="rounded-lg lg:col-span-1">
          <Card className="glass-highlight lv-emerald-beam h-full border-success/25 glass-strong">
            <CardContent className="flex flex-col items-center gap-5 p-5 sm:flex-row sm:gap-6 sm:p-6">
              <ProgressRing
                value={score}
                label={`Security score ${score} out of 100`}
                tone={band.tone}
              />
              <div className="space-y-2">
                <p className="text-lg font-semibold">{band.label}</p>
                <p className="text-sm text-muted-foreground">{band.summary}</p>
                <StatusBadge tone={band.tone}>
                  {profile.data?.mfaEnabled ? "2FA on" : "2FA off"}
                </StatusBadge>
              </div>
            </CardContent>
          </Card>
        </Tilt3DCard>
        <Card className="glass lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Always on</CardTitle>
            <p className="text-sm text-muted-foreground">Built-in platform protections.</p>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 sm:grid-cols-2">
              {[
                { icon: Lock, text: "AES-256-GCM encrypted fields" },
                { icon: ShieldCheck, text: "Server-side auth + row-level security" },
                { icon: KeyRound, text: "Hashed, expiring, revocable access links" },
                { icon: ActivityIcon, text: "Append-only security audit log" },
              ].map(({ icon: Icon, text }) => (
                <li
                  key={text}
                  className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm"
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <span className="text-muted-foreground">{text}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <SectionHeading title="Controls" description="Live status and point weight per control." />
        <StaggerGrid className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {checks.map((check) => (
            <StaggerItem key={check.id} className="scroll-reveal">
              <SecurityCard
                check={check}
                icon={icons[check.id as keyof typeof icons] ?? ShieldCheck}
              />
            </StaggerItem>
          ))}
        </StaggerGrid>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AccessOverview snapshot={legacy.state?.snapshot ?? null} />
        <AuthenticationCard
          recoveryEmail={Boolean(profile.data?.alternateEmail)}
          events={activity.data?.items ?? []}
        />
      </div>

      <LiveAccessLinks />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-base">Active sessions</CardTitle>
            <p className="text-sm text-muted-foreground">
              Signed-in devices. Revocation is logged.
            </p>
          </CardHeader>
          <CardContent>
            {clerkSessions.loading ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                Loading your devices…
              </p>
            ) : clerkSessions.sessions.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                No other active sessions.
              </p>
            ) : (
              <ul className="space-y-2">
                {(showAllSessions ? sessions : sessions.slice(0, SESSIONS_SHOWN)).map((session) => {
                  const activityInfo = session.latestActivity;
                  const deviceLabel = activityInfo?.deviceType ?? "Unknown device";
                  const Icon = /phone|mobile|android|ios/i.test(deviceLabel) ? Smartphone : Monitor;
                  const isCurrent = session.id === currentSessionId;
                  const place = [activityInfo?.city, activityInfo?.country]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <li
                      key={session.id}
                      className="flex items-center gap-3 rounded-lg border border-border p-3"
                    >
                      <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {activityInfo?.browserName ?? "Browser"} · {deviceLabel}
                          {isCurrent && (
                            <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-medium text-success">
                              This device
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {place ? `${place} · ` : ""}active{" "}
                          {formatRelative(
                            session.lastActiveAt.toISOString(),
                            Math.max(now, session.lastActiveAt.getTime()),
                          )}
                        </p>
                      </div>
                      {!isCurrent && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            try {
                              await clerkSessions.revoke(session.id);
                              toast.success("Session revoked");
                            } catch {
                              toast.error("Could not revoke that session.");
                            }
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {clerkSessions.sessions.length > SESSIONS_SHOWN && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-3 w-full"
                aria-expanded={showAllSessions}
                onClick={() => setShowAllSessions((value) => !value)}
              >
                {showAllSessions
                  ? "Show fewer sessions"
                  : `Show all ${clerkSessions.sessions.length} sessions`}
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-base">Recommendations</CardTitle>
            <p className="text-sm text-muted-foreground">Ordered by impact.</p>
          </CardHeader>
          <CardContent>
            {recommendations.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                All controls active.
              </p>
            ) : (
              <ul className="space-y-2">
                {recommendations.map((rec) => (
                  <li key={rec.id}>
                    <Link
                      href={rec.href ?? "/settings"}
                      className="group flex items-center gap-3 rounded-lg border border-border p-3 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${rec.status === "risk" ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning"}`}
                      >
                        <ShieldCheck className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{rec.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {rec.detail}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-4 text-muted-foreground opacity-65 transition-transform [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:translate-x-0.5 [@media(hover:hover)]:group-hover:opacity-100"
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div id="audit" className="scroll-mt-24 space-y-4">
        <SectionHeading
          title="Recent security events"
          description="Sign-ins, reveals, links, and switch changes."
        />
        <Card className="glass">
          <CardContent className="p-5">
            <ActivityFeed items={securityEvents} limit={10} emptyTitle="No security events yet" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
