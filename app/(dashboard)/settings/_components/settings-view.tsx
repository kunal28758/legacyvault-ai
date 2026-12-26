"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useClerk, useSession, useUser } from "@clerk/nextjs";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  ExternalLink,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  Smartphone,
  Sun,
  Trash2,
  UserRound,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";

const MfaManagementCard = dynamic(
  () => import("@/components/security/mfa-management-card").then((m) => m.MfaManagementCard),
  { ssr: false },
);
import { FormField } from "@/components/shared/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorState } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClerkSessions } from "@/hooks/use-clerk-sessions";
import { useNow } from "@/hooks/use-now";
import {
  useCancelAccountDeletion,
  useDeleteAccountNow,
  useExportMyData,
  type ExportFormat,
  useProfile,
  useRefreshProfile,
  useRequestAccountDeletion,
  useUpdatePreferences,
  useUpdateProfile,
  type UserProfile,
} from "@/hooks/use-profile";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import { ApiError } from "@/lib/client/api-client";
import { downloadFile } from "@/lib/client/download";
import { ACCOUNT_DELETION_GRACE_DAYS, DELETE_NOW_PHRASE } from "@/lib/client/user-constants";

/**
 * Preference defaults.
 *
 * `users.preferences` and friends are free-form JSON, so the view reads through
 * these rather than assuming a shape that an older row may not have.
 */
const DEFAULT_PREFERENCES = {
  currency: "INR",
  dateFormat: "DD MMM YYYY",
  compactSidebar: false,
} as const;

const DEFAULT_NOTIFICATIONS = {
  email: true,
  securityAlerts: true,
  checkInReminders: true,
  productUpdates: false,
} as const;

const DEFAULT_SECURITY = {
  idleTimeoutMinutes: 30 as number | null,
  loginNotifications: true,
  securityReviewReminder: true,
} as const;
import { formatDate, formatRelative, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface SettingsUser {
  name: string;
  email: string | null;
  imageUrl: string | null;
}

const TABS = ["profile", "preferences", "notifications", "security", "account"] as const;
type Tab = (typeof TABS)[number];

/**
 * Settings (tasks T056/T184/T189). Profile, preferences, notifications, data
 * export/deletion and session controls are API-backed; password and two-factor
 * authentication open Clerk's own account portal, which owns enrolment and
 * verification, and the MFA state shown is Clerk's live value.
 */
export function SettingsView({
  user,
  clerkEnabled,
}: {
  user: SettingsUser;
  clerkEnabled: boolean;
}) {
  const profile = useProfile();
  const updatePreferencesMutation = useUpdatePreferences();
  const clerkSessions = useClerkSessions();
  const { resolvedTheme, setTheme } = useTheme();
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = useNow();
  const requested = searchParams.get("tab");
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "profile";
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteNowOpen, setDeleteNowOpen] = useState(false);
  const [deleteNowPhrase, setDeleteNowPhrase] = useState("");
  const exportMyData = useExportMyData();
  const requestDeletion = useRequestAccountDeletion();
  const cancelDeletion = useCancelAccountDeletion();
  const deleteNow = useDeleteAccountNow();
  const deletionRequestedAt = profile.data?.deletionRequestedAt ?? null;
  const deletesAt = deletionRequestedAt
    ? new Date(Date.parse(deletionRequestedAt) + ACCOUNT_DELETION_GRACE_DAYS * 86_400_000)
    : null;
  const reverified = useReverifiedAction();
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [webhookDraft, setWebhookDraft] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState<ProfileFormValues | null>(null);

  async function runExport(format: ExportFormat, title: string) {
    setExporting(format);
    try {
      // Straight from the response to a download: the file holds decrypted
      // fields and is never cached or stored.
      const file = await reverified(() => exportMyData(format));
      downloadFile(file.blob, file.filename ?? `legacyvault-export-${todayStamp()}.${format}`);
      toast.success(`${title} downloaded`);
    } catch (error) {
      if (!isReverificationCancelled(error)) {
        toast.error(error instanceof ApiError ? error.message : "Could not prepare your export.");
      }
    } finally {
      setExporting(null);
    }
  }

  // Clerk owns two-factor enrolment; this reads its live, authoritative state
  // and opens its own UI for changes. The mirror the dashboard/security score
  // read is re-synced below when Clerk's state moves ahead of it.
  const { user: clerkUser } = useUser();
  const { session } = useSession();
  const currentSessionId = session?.id ?? null;
  const clerk = useClerk();
  const { mutate: syncMirror } = useRefreshProfile();
  const liveMfaEnabled = clerkUser?.twoFactorEnabled ?? profile.data?.mfaEnabled ?? false;
  const syncedMfaRef = useRef<boolean | null>(null);

  const mirroredMfa = profile.data?.mfaEnabled;
  const clerkMfa = clerkUser?.twoFactorEnabled;
  useEffect(() => {
    if (clerkMfa === undefined || mirroredMfa === undefined) return;
    if (clerkMfa === mirroredMfa) return;
    // One sync attempt per target value, so a transient Clerk failure cannot
    // spin the effect.
    if (syncedMfaRef.current === clerkMfa) return;
    syncedMfaRef.current = clerkMfa;
    syncMirror();
  }, [clerkMfa, mirroredMfa, syncMirror]);

  if (profile.isPending) return <PageSkeleton stats={0} />;
  if (profile.isError || !profile.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="System"
          title="Settings"
          description="Profile, security, alerts, and data controls."
        />
        <ErrorState
          title="Could not load your settings"
          description="We stopped before rendering defaults so none of your saved preferences can be overwritten."
          onRetry={() => void profile.refetch()}
        />
      </div>
    );
  }

  const prefs = {
    ...DEFAULT_PREFERENCES,
    ...(profile.data?.preferences ?? {}),
    notificationPreferences: {
      ...DEFAULT_NOTIFICATIONS,
      ...(profile.data?.notificationPreferences ?? {}),
    },
    securityPreferences: {
      ...DEFAULT_SECURITY,
      ...(profile.data?.securityPreferences ?? {}),
    },
  } as {
    currency: string;
    dateFormat: string;
    compactSidebar: boolean;
    reminderChannels?: {
      webhookUrl?: string | null;
      smsEnabled?: boolean;
      whatsappEnabled?: boolean;
      phone?: string | null;
    };
    notificationPreferences: Record<string, boolean>;
    securityPreferences: {
      idleTimeoutMinutes: number | null;
      loginNotifications: boolean;
      securityReviewReminder: boolean;
    };
  };

  /** Merges a patch into the three preference objects and saves it. */
  const updatePreferences = async (patch: Record<string, unknown>): Promise<boolean> => {
    const { notificationPreferences, securityPreferences, ...rest } = patch;
    try {
      await updatePreferencesMutation.mutateAsync({
        ...(Object.keys(rest).length > 0
          ? {
              preferences: {
                // Keep every stored key (e.g. recorded life events), then apply the edit.
                ...(profile.data?.preferences ?? {}),
                currency: prefs.currency,
                dateFormat: prefs.dateFormat,
                compactSidebar: prefs.compactSidebar,
                ...rest,
              },
            }
          : {}),
        ...(notificationPreferences
          ? { notificationPreferences: notificationPreferences as Record<string, unknown> }
          : {}),
        ...(securityPreferences
          ? { securityPreferences: securityPreferences as Record<string, unknown> }
          : {}),
      });
      return true;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not save that preference.");
      return false;
    }
  };
  // The view only renders after hydration, so next-themes has resolved by now.
  const isDark = resolvedTheme !== "light";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System"
        title="Settings"
        description="Profile, security, alerts, and data controls."
      />

      <Tabs
        value={tab}
        onValueChange={(v) => router.replace(`/settings?tab=${v}`)}
        className="gap-6"
      >
        <TabsList className="h-auto w-full flex-wrap justify-start glass sm:w-fit">
          <TabsTrigger value="profile" className="h-9 px-3">
            <UserRound /> Profile
          </TabsTrigger>
          <TabsTrigger value="preferences" className="h-9 px-3">
            <Palette /> Preferences
          </TabsTrigger>
          <TabsTrigger value="notifications" className="h-9 px-3">
            <Bell /> Notifications
          </TabsTrigger>
          <TabsTrigger value="security" className="h-9 px-3">
            <Fingerprint /> Security
          </TabsTrigger>
          <TabsTrigger value="account" className="h-9 px-3">
            <KeyRound /> Account
          </TabsTrigger>
        </TabsList>

        {/* Profile */}
        <TabsContent value="profile" className="space-y-4">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Identity</CardTitle>
              <CardDescription>Managed by your sign-in provider.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <Avatar size="lg" className="size-16">
                {user.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
                <AvatarFallback className="bg-gradient-brand text-lg text-primary-foreground">
                  {initials(user.name)}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <p className="text-lg font-semibold">{user.name}</p>
                <p className="text-sm text-muted-foreground">{user.email ?? "No email on file"}</p>
              </div>
              <Button
                variant="outline"
                disabled={!clerkEnabled}
                onClick={() => void clerk.openUserProfile()}
              >
                <ExternalLink data-icon="inline-start" />
                Manage with Clerk
              </Button>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Personal details</CardTitle>
              <CardDescription>
                Used in your plan and account recovery. ID numbers are encrypted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileForm
                saved={profile.data}
                draft={profileDraft}
                onDraftChange={setProfileDraft}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Preferences */}
        <TabsContent value="preferences" className="space-y-4">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Appearance</CardTitle>
              <CardDescription>LegacyVault is dark-first; light mode is available.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Theme">
                {[
                  { value: "dark", label: "Dark", icon: Moon, active: isDark },
                  { value: "light", label: "Light", icon: Sun, active: !isDark },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={option.active}
                    onClick={() => setTheme(option.value)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      option.active
                        ? "border-primary/60 bg-primary/5"
                        : "border-border hover:bg-muted/40",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-10 items-center justify-center rounded-lg border",
                        option.value === "dark"
                          ? "border-primary/30 bg-background text-primary"
                          : "border-border bg-card text-primary",
                      )}
                    >
                      <option.icon className="size-5" aria-hidden />
                    </span>
                    <span>
                      <span className="block text-sm font-medium">{option.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {option.value === "dark"
                          ? "Default · glassmorphism on deep navy"
                          : "Bright surfaces, same accents"}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Interface</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 font-normal">
                <span>
                  <span className="block text-sm font-medium">Compact sidebar</span>
                  <span className="block text-xs text-muted-foreground">
                    Show icons only on large screens
                  </span>
                </span>
                <Switch
                  checked={prefs.compactSidebar}
                  onCheckedChange={(v) => updatePreferences({ compactSidebar: Boolean(v) })}
                />
              </Label>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Currency">
                  {(props) => (
                    <Select
                      value={prefs.currency}
                      onValueChange={(v) => updatePreferences({ currency: String(v ?? "INR") })}
                      items={["INR", "USD", "EUR", "GBP"].map((c) => ({ value: c, label: c }))}
                    >
                      <SelectTrigger id={props.id} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["INR", "USD", "EUR", "GBP"].map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
                <FormField label="Date format">
                  {(props) => (
                    <Select
                      value={prefs.dateFormat}
                      onValueChange={(v) =>
                        updatePreferences({ dateFormat: v as typeof prefs.dateFormat })
                      }
                      items={["DD MMM YYYY", "MM/DD/YYYY", "YYYY-MM-DD"].map((c) => ({
                        value: c,
                        label: c,
                      }))}
                    >
                      <SelectTrigger id={props.id} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["DD MMM YYYY", "MM/DD/YYYY", "YYYY-MM-DD"].map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Notifications */}
        <TabsContent value="notifications" className="space-y-4">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Notification channels</CardTitle>
              <CardDescription>Critical security alerts always stay on.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                {
                  key: "email",
                  label: "Email notifications",
                  description: "Receive notifications by email as well as in the app",
                },
                {
                  key: "securityAlerts",
                  label: "Security alerts",
                  description: "New device sign-ins, failed attempts, revoked sessions",
                  locked: true,
                },
                {
                  key: "checkInReminders",
                  label: "Check-in reminders",
                  description: "Dead Man’s Switch reminders before the window closes",
                },
                {
                  key: "productUpdates",
                  label: "Product updates",
                  description: "Occasional news about new capabilities",
                },
              ].map((item) => (
                <Label
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 font-normal"
                >
                  <span>
                    <span className="block text-sm font-medium">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">{item.description}</span>
                  </span>
                  <Switch
                    checked={
                      prefs.notificationPreferences[
                        item.key as keyof typeof prefs.notificationPreferences
                      ]
                    }
                    disabled={item.locked}
                    onCheckedChange={(v) =>
                      updatePreferences({
                        notificationPreferences: {
                          ...prefs.notificationPreferences,
                          [item.key]: Boolean(v),
                        },
                      })
                    }
                  />
                </Label>
              ))}
            </CardContent>
          </Card>

          <Card className="glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="size-4 text-primary" aria-hidden />
                Backup reminder channels (DMS &amp; Emergency)
              </CardTitle>
              <CardDescription>
                Optional HTTPS webhook or phone backup for switch and emergency alerts.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Backup HTTPS webhook URL">
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      type="url"
                      placeholder="https://hooks.example.com/legacyvault"
                      value={webhookDraft ?? prefs.reminderChannels?.webhookUrl ?? ""}
                      onChange={(e) => setWebhookDraft(e.target.value)}
                    />
                  )}
                </FormField>
                <FormField label="Phone (E.164 for SMS / WhatsApp)">
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      type="tel"
                      placeholder="+919876543210"
                      value={phoneDraft ?? prefs.reminderChannels?.phone ?? ""}
                      onChange={(e) => setPhoneDraft(e.target.value)}
                    />
                  )}
                </FormField>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 font-normal">
                  <span>
                    <span className="block text-sm font-medium">SMS backup reminders</span>
                    <span className="block text-xs text-muted-foreground">
                      Requires Twilio SMS config on server
                    </span>
                  </span>
                  <Switch
                    checked={prefs.reminderChannels?.smsEnabled ?? false}
                    onCheckedChange={(v) =>
                      updatePreferences({
                        reminderChannels: {
                          ...(prefs.reminderChannels ?? {}),
                          webhookUrl:
                            (webhookDraft ?? prefs.reminderChannels?.webhookUrl ?? "").trim() ||
                            null,
                          phone: (phoneDraft ?? prefs.reminderChannels?.phone ?? "").trim() || null,
                          smsEnabled: Boolean(v),
                        },
                      }).then((ok) => {
                        if (ok) {
                          setWebhookDraft(null);
                          setPhoneDraft(null);
                        }
                      })
                    }
                  />
                </Label>
                <Label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 font-normal">
                  <span>
                    <span className="block text-sm font-medium">WhatsApp backup reminders</span>
                    <span className="block text-xs text-muted-foreground">
                      Requires Twilio WhatsApp config on server
                    </span>
                  </span>
                  <Switch
                    checked={prefs.reminderChannels?.whatsappEnabled ?? false}
                    onCheckedChange={(v) =>
                      updatePreferences({
                        reminderChannels: {
                          ...(prefs.reminderChannels ?? {}),
                          webhookUrl:
                            (webhookDraft ?? prefs.reminderChannels?.webhookUrl ?? "").trim() ||
                            null,
                          phone: (phoneDraft ?? prefs.reminderChannels?.phone ?? "").trim() || null,
                          whatsappEnabled: Boolean(v),
                        },
                      }).then((ok) => {
                        if (ok) {
                          setWebhookDraft(null);
                          setPhoneDraft(null);
                        }
                      })
                    }
                  />
                </Label>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={updatePreferencesMutation.isPending}
                onClick={() => {
                  void (async () => {
                    const nextWebhook = (
                      webhookDraft ??
                      prefs.reminderChannels?.webhookUrl ??
                      ""
                    ).trim();
                    const nextPhone = (phoneDraft ?? prefs.reminderChannels?.phone ?? "").trim();
                    const saved = await updatePreferences({
                      reminderChannels: {
                        ...(prefs.reminderChannels ?? {}),
                        webhookUrl: nextWebhook || null,
                        phone: nextPhone || null,
                      },
                    });
                    if (saved) {
                      setWebhookDraft(null);
                      setPhoneDraft(null);
                      toast.success("Backup reminder channels updated");
                    }
                  })();
                }}
              >
                <Webhook data-icon="inline-start" />
                Save reminder channels
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Security */}
        <TabsContent value="security" className="space-y-4">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Authentication</CardTitle>
              <CardDescription>Password, 2FA, and backup codes managed by Clerk.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Two-factor authentication</p>
                  <p className="text-xs text-muted-foreground">
                    Authenticator app (TOTP) with one-time backup codes
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={liveMfaEnabled ? "success" : "warning"}>
                    {liveMfaEnabled ? "Enabled" : "Off"}
                  </StatusBadge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!clerkEnabled}
                    onClick={() => void clerk.openUserProfile()}
                  >
                    {liveMfaEnabled ? "Manage" : "Enable"}
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Password</p>
                  <p className="text-xs text-muted-foreground">
                    Minimum 12 characters; other sessions are signed out on reset
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!clerkEnabled}
                  onClick={() => void clerk.openUserProfile()}
                >
                  Change
                </Button>
              </div>
            </CardContent>
          </Card>
          <MfaManagementCard
            clerkEnabled={clerkEnabled}
            liveMfaEnabled={liveMfaEnabled}
            returnTo={searchParams.get("returnTo")}
          />
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Session behaviour</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                label="Sign me out after inactivity"
                hint="Enforced in the app; the platform session itself lasts at most 24 hours."
              >
                {(props) => (
                  <Select
                    value={String(prefs.securityPreferences.idleTimeoutMinutes ?? "off")}
                    onValueChange={(v) =>
                      updatePreferences({
                        securityPreferences: {
                          ...prefs.securityPreferences,
                          idleTimeoutMinutes: v === "off" ? null : Number(v),
                        },
                      })
                    }
                    items={[
                      { value: "15", label: "15 minutes" },
                      { value: "30", label: "30 minutes" },
                      { value: "60", label: "1 hour" },
                      { value: "240", label: "4 hours" },
                      { value: "off", label: "Off" },
                    ]}
                  >
                    <SelectTrigger id={props.id} className="w-full sm:w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[
                        { value: "15", label: "15 minutes" },
                        { value: "30", label: "30 minutes" },
                        { value: "60", label: "1 hour" },
                        { value: "240", label: "4 hours" },
                        { value: "off", label: "Off" },
                      ].map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <Label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 font-normal">
                <span>
                  <span className="block text-sm font-medium">New sign-in notifications</span>
                  <span className="block text-xs text-muted-foreground">
                    Email me when a new device or location signs in
                  </span>
                </span>
                <Switch
                  checked={prefs.securityPreferences.loginNotifications}
                  onCheckedChange={(v) =>
                    updatePreferences({
                      securityPreferences: {
                        ...prefs.securityPreferences,
                        loginNotifications: Boolean(v),
                      },
                    })
                  }
                />
              </Label>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Active sessions</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {clerkSessions.sessions.map((s) => {
                  const info = s.latestActivity;
                  const deviceLabel = info?.deviceType ?? "Unknown device";
                  const Icon = /phone|mobile|android|ios/i.test(deviceLabel) ? Smartphone : Monitor;
                  const place = [info?.city, info?.country].filter(Boolean).join(", ");
                  const isCurrent = s.id === currentSessionId;
                  return (
                    <li
                      key={s.id}
                      className="flex items-center gap-3 rounded-lg border border-border p-3"
                    >
                      <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {info?.browserName ?? "Browser"} · {deviceLabel}
                          {isCurrent && (
                            <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-medium text-success">
                              This device
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {place ? `${place} · ` : ""}active{" "}
                          {formatRelative(s.lastActiveAt.toISOString(), now)}
                        </p>
                      </div>
                      {!isCurrent && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            try {
                              await clerkSessions.revoke(s.id);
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
            </CardContent>
          </Card>
        </TabsContent>

        {/* Account */}
        <TabsContent value="account" className="space-y-4">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="text-base">Your data</CardTitle>
              <CardDescription>
                Export your vault metadata, plans, contacts, and audit history. Re-verification
                required.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="grid gap-3 md:grid-cols-3" aria-label="Export formats">
                {EXPORT_OPTIONS.map((option) => (
                  <li
                    key={option.format}
                    className={cn(
                      "flex flex-col gap-3 rounded-xl border p-4 transition-colors duration-200 hover:border-primary/40",
                      option.format === "xlsx" ? "border-primary/35 bg-primary/5" : "border-border",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-lg",
                          option.format === "xlsx"
                            ? "bg-primary/15 text-primary"
                            : "bg-accent text-accent-foreground",
                        )}
                      >
                        <option.icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold">{option.title}</h3>
                        <p
                          id={`export-${option.format}-description`}
                          className="text-xs leading-5 text-muted-foreground"
                        >
                          {option.description}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant={option.format === "xlsx" ? "default" : "outline"}
                      size="sm"
                      className="mt-auto w-fit"
                      loading={exporting === option.format}
                      disabled={exporting !== null}
                      aria-describedby={`export-${option.format}-description`}
                      onClick={() => void runExport(option.format, option.title)}
                    >
                      {exporting === option.format ? "Preparing…" : option.action}
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-5">
                <LockKeyhole className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                <span>
                  Export contains unencrypted sensitive fields — store safely. Media files
                  themselves are excluded.
                </span>
              </p>
            </CardContent>
          </Card>
          <Card className="border-destructive/30 glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base text-destructive">
                <AlertTriangle className="size-4" aria-hidden /> Delete account
              </CardTitle>
              <CardDescription>
                Schedule deletion with a grace period or delete immediately. Re-verification
                required.
              </CardDescription>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm text-muted-foreground">
                Want a copy first?
                <Button
                  variant="link"
                  size="sm"
                  loading={exporting === "xlsx"}
                  disabled={exporting !== null}
                  onClick={() => void runExport("xlsx", "Excel workbook")}
                >
                  {exporting !== "xlsx" && <FileSpreadsheet data-icon="inline-start" />}
                  Download your data (.xlsx)
                </Button>
              </p>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <section
                aria-labelledby="schedule-deletion-title"
                className="flex flex-col gap-3 rounded-xl border border-border p-4"
              >
                <h3
                  id="schedule-deletion-title"
                  className="flex items-center gap-2 text-sm font-semibold"
                >
                  <CalendarClock className="size-4 text-warning" aria-hidden />
                  Schedule account deletion
                </h3>
                {deletionRequestedAt && deletesAt ? (
                  <>
                    <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm leading-6">
                      Scheduled {formatRelative(deletionRequestedAt, now)}. Your account will be
                      permanently deleted on <strong>{formatDate(deletesAt.toISOString())}</strong>{" "}
                      (or within a day after). It is read-only until then, and you can cancel any
                      time before.
                    </p>
                    <Button
                      variant="outline"
                      className="mt-auto w-fit"
                      disabled={cancelDeletion.isPending}
                      onClick={() => {
                        void (async () => {
                          try {
                            await cancelDeletion.mutateAsync();
                            toast.success("Deletion cancelled — your account is active again");
                          } catch (error) {
                            toast.error(
                              error instanceof ApiError
                                ? error.message
                                : "Could not cancel the deletion.",
                            );
                          }
                        })();
                      }}
                    >
                      Cancel scheduled deletion
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {ACCOUNT_DELETION_GRACE_DAYS}-day grace period. Read-only until deleted;
                      cancel anytime.
                    </p>
                    <Button
                      variant="outline"
                      className="mt-auto w-fit"
                      onClick={() => setDeleteOpen(true)}
                    >
                      <CalendarClock data-icon="inline-start" />
                      Schedule deletion
                    </Button>
                  </>
                )}
              </section>
              <section
                aria-labelledby="delete-now-title"
                className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4"
              >
                <h3
                  id="delete-now-title"
                  className="flex items-center gap-2 text-sm font-semibold text-destructive"
                >
                  <Trash2 className="size-4" aria-hidden />
                  Delete account permanently now
                </h3>
                <p className="text-sm leading-6 text-muted-foreground">
                  Immediate and permanent — no undo. All vault records and sign-in are deleted.
                </p>
                <Button
                  variant="destructive"
                  className="mt-auto w-fit"
                  onClick={() => {
                    setDeleteNowPhrase("");
                    setDeleteNowOpen(true);
                  }}
                >
                  <Trash2 data-icon="inline-start" />
                  Delete permanently now
                </Button>
              </section>
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">
            Looking for the legal notice? LegacyVault AI provides secure organization and
            informational assistance, not legal advice. See the{" "}
            <Link href="/" className="underline">
              product overview
            </Link>
            .
          </p>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Schedule account deletion?"
        description={`Your account enters a ${ACCOUNT_DELETION_GRACE_DAYS}-day grace period, after which everything is permanently deleted. You can cancel until then. The security audit log is retained.`}
        confirmLabel="Schedule deletion"
        variant="destructive"
        requiresReverification
        acknowledgement={`I understand my legacy plan, assets, documents and beneficiary access will be deleted after ${ACCOUNT_DELETION_GRACE_DAYS} days unless I cancel.`}
        onConfirm={async () => {
          try {
            const { deletesAt: scheduledFor } = await reverified(() =>
              requestDeletion.mutateAsync(),
            );
            toast.success(
              `Deletion scheduled for ${formatDate(scheduledFor)} — you can cancel until then`,
            );
          } catch (error) {
            if (isReverificationCancelled(error)) return;
            toast.error(error instanceof ApiError ? error.message : "Could not request deletion.");
          }
        }}
      />

      <ConfirmDialog
        open={deleteNowOpen}
        onOpenChange={setDeleteNowOpen}
        title="Delete your account permanently now?"
        description="Permanent — ends access and deletes your vault, plans, and login. Audit log stays."
        confirmLabel="Delete permanently now"
        variant="destructive"
        requiresReverification
        confirmDisabled={deleteNowPhrase !== DELETE_NOW_PHRASE}
        acknowledgement="I understand this is permanent and that LegacyVault cannot restore my account or data."
        onConfirm={async () => {
          try {
            const { status } = await reverified(() => deleteNow.mutateAsync(deleteNowPhrase));
            const target = `/account-deleted?status=${status === "DELETED" ? "complete" : "pending"}`;
            // The session was revoked server-side; this clears it here too.
            await clerk.signOut({ redirectUrl: target }).catch(() => router.replace(target));
          } catch (error) {
            if (isReverificationCancelled(error)) return;
            toast.error(
              error instanceof ApiError ? error.message : "Could not delete your account.",
            );
          }
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="delete-now-phrase">
            Type <span className="font-mono font-semibold">{DELETE_NOW_PHRASE}</span> to confirm
          </Label>
          <Input
            id="delete-now-phrase"
            value={deleteNowPhrase}
            onChange={(event) => setDeleteNowPhrase(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

interface ProfileFormValues {
  phone: string;
  alternateEmail: string;
  dateOfBirth: string;
  city: string;
  country: string;
}

const PRESERVED_ADDRESS_KEYS = ["line1", "line2", "state", "postalCode"] as const;

function profileValuesFrom(saved: UserProfile | undefined): ProfileFormValues {
  const address = (saved?.address ?? {}) as { city?: string; country?: string };
  return {
    phone: saved?.phone ?? "",
    alternateEmail: saved?.alternateEmail ?? "",
    dateOfBirth: saved?.dateOfBirth ?? "",
    city: address.city ?? "",
    country: address.country ?? "",
  };
}

function isProfileDirty(current: ProfileFormValues, baseline: ProfileFormValues): boolean {
  return (
    current.phone.trim() !== baseline.phone.trim() ||
    current.alternateEmail.trim().toLowerCase() !== baseline.alternateEmail.trim().toLowerCase() ||
    current.dateOfBirth !== baseline.dateOfBirth ||
    current.city.trim() !== baseline.city.trim() ||
    current.country.trim() !== baseline.country.trim()
  );
}

/**
 * The app-owned half of the profile.
 *
 * Name, email and password belong to Clerk and are changed there (FR-B007);
 * these are the columns `PATCH /users/me` may write. Draft state is lifted into
 * `SettingsView` so switching tabs never discards unsaved edits.
 */
function ProfileForm({
  saved,
  draft,
  onDraftChange,
}: {
  saved: UserProfile | undefined;
  draft: ProfileFormValues | null;
  onDraftChange: (next: ProfileFormValues | null) => void;
}) {
  const updateProfile = useUpdateProfile();
  const [saveError, setSaveError] = useState<string | null>(null);
  const baseline = profileValuesFrom(saved);
  const values = draft ?? baseline;
  const dirty = draft !== null && isProfileDirty(draft, baseline);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const updateField = <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) => {
    setSaveError(null);
    onDraftChange({ ...values, [key]: value });
  };

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setSaveError(null);
        void (async () => {
          try {
            const nextAddress: Record<string, string> = {};
            const existingAddress = saved?.address ?? {};
            for (const key of PRESERVED_ADDRESS_KEYS) {
              const raw = existingAddress[key];
              if (typeof raw === "string" && raw.trim()) {
                nextAddress[key] = raw.trim();
              }
            }
            const city = values.city.trim();
            const country = values.country.trim();
            if (city) nextAddress.city = city;
            if (country) nextAddress.country = country;

            await updateProfile.mutateAsync({
              phone: values.phone.trim() || null,
              alternateEmail: values.alternateEmail.trim().toLowerCase() || null,
              dateOfBirth: values.dateOfBirth || null,
              address: Object.keys(nextAddress).length > 0 ? nextAddress : null,
            });
            onDraftChange(null);
            toast.success("Profile saved");
          } catch (error) {
            const message =
              error instanceof ApiError ? error.message : "Could not save your profile.";
            setSaveError(message);
            toast.error(message);
          }
        })();
      }}
    >
      <FormField label="Phone" optional>
        {(props) => (
          <Input
            {...props}
            type="tel"
            value={values.phone}
            onChange={(e) => updateField("phone", e.target.value)}
          />
        )}
      </FormField>
      <FormField label="Alternate email" optional hint="Used for recovery notices only.">
        {(props) => (
          <Input
            {...props}
            type="email"
            value={values.alternateEmail}
            onChange={(e) => updateField("alternateEmail", e.target.value)}
          />
        )}
      </FormField>
      <FormField label="Date of birth">
        {(props) => (
          <Input
            {...props}
            type="date"
            value={values.dateOfBirth}
            onChange={(e) => updateField("dateOfBirth", e.target.value)}
          />
        )}
      </FormField>
      <FormField label="City">
        {(props) => (
          <Input
            {...props}
            value={values.city}
            onChange={(e) => updateField("city", e.target.value)}
          />
        )}
      </FormField>
      <FormField label="Country">
        {(props) => (
          <Input
            {...props}
            value={values.country}
            onChange={(e) => updateField("country", e.target.value)}
          />
        )}
      </FormField>
      <div className="flex flex-wrap items-end gap-2 sm:justify-end">
        {dirty ? (
          <>
            <span className="mr-auto text-xs font-medium text-warning sm:mr-1">
              Unsaved changes
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={updateProfile.isPending}
              onClick={() => {
                setSaveError(null);
                onDraftChange(null);
              }}
            >
              Discard
            </Button>
          </>
        ) : null}
        <Button
          type="submit"
          loading={updateProfile.isPending}
          disabled={!dirty || updateProfile.isPending}
        >
          {updateProfile.isPending ? "Saving…" : "Save profile"}
        </Button>
      </div>
      {saveError && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {saveError}
        </p>
      )}
    </form>
  );
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

const EXPORT_OPTIONS: {
  format: ExportFormat;
  title: string;
  description: string;
  action: string;
  icon: typeof FileSpreadsheet;
}[] = [
  {
    format: "xlsx",
    title: "Excel workbook",
    description: "One sheet per category. Opens in Excel, Numbers and Google Sheets.",
    action: "Download .xlsx",
    icon: FileSpreadsheet,
  },
  {
    format: "csv",
    title: "CSV files",
    description: "A ZIP with one UTF-8 CSV per category, for other tools.",
    action: "Download .zip",
    icon: FileArchive,
  },
  {
    format: "json",
    title: "JSON (advanced)",
    description: "The raw records, including internal ids, for developers and data portability.",
    action: "Download .json",
    icon: FileJson,
  },
];
