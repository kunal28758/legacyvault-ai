"use client";

import { useState } from "react";
import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  LifeBuoy,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRefreshProfile, useRevokeOtherSessions, useSecurityStatus } from "@/hooks/use-profile";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import { ApiError } from "@/lib/client/api-client";

interface PendingTotpSetup {
  secret: string;
  uri: string;
}

function safeInternalReturnPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.startsWith("/dead-man-switch") || raw.startsWith("/security-center")) return raw;
  return null;
}

function formatSecretBlocks(secret: string): string {
  return secret
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

function formatClerkErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error && typeof error === "object") {
    const record = error as {
      errors?: Array<{ longMessage?: string; message?: string; code?: string }>;
      message?: string;
    };
    const first = record.errors?.[0];
    if (first?.code === "form_code_incorrect") {
      return "That 6-digit code did not match. Wait for a fresh code in your authenticator app and try again.";
    }
    if (first?.longMessage) return first.longMessage;
    if (first?.message) return first.message;
    if (typeof record.message === "string" && record.message) return record.message;
  }
  return fallback;
}

export function MfaManagementCard({
  clerkEnabled,
  liveMfaEnabled,
  returnTo,
}: {
  clerkEnabled: boolean;
  liveMfaEnabled: boolean;
  returnTo: string | null;
}) {
  const { user: clerkUser } = useUser();
  const clerk = useClerk();
  const refreshProfile = useRefreshProfile();
  const securityStatus = useSecurityStatus(clerkEnabled);
  const revokeOtherSessions = useRevokeOtherSessions();
  const reverified = useReverifiedAction();

  const [pendingTotp, setPendingTotp] = useState<PendingTotpSetup | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [backupCodesSavedAck, setBackupCodesSavedAck] = useState(false);
  const [busyAction, setBusyAction] = useState<
    "start_totp" | "verify_totp" | "regen_codes" | "disable_totp" | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [disableConfirmed, setDisableConfirmed] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  const safeReturnTo = safeInternalReturnPath(returnTo);
  const totpEnabled = Boolean(
    clerkUser?.totpEnabled ?? securityStatus.data?.totpEnabled ?? liveMfaEnabled,
  );
  const backupCodeEnabled = Boolean(
    clerkUser?.backupCodeEnabled ?? securityStatus.data?.backupCodeEnabled ?? false,
  );
  const dmsStatus = securityStatus.data?.dmsStatus ?? null;
  const dmsRequiresMfa = Boolean(securityStatus.data?.dmsRequiresMfa);
  const recoveryHoldUntil = securityStatus.data?.recoveryHoldUntil ?? null;
  const providerUnavailable =
    securityStatus.error instanceof ApiError && securityStatus.error.isAuthProviderUnavailable;

  const supportsInlineTotp = typeof clerkUser?.createTOTP === "function";
  const supportsBackupCodes = typeof clerkUser?.createBackupCode === "function";
  const supportsDisableTotp = typeof clerkUser?.disableTOTP === "function";

  async function syncSecurityState() {
    try {
      await (clerkUser as { reload?: () => Promise<unknown> } | null | undefined)?.reload?.();
    } catch {
      // Reload failure falls back to backend security-status refresh below.
    }
    try {
      await refreshProfile.mutateAsync();
    } catch {
      // Security status query invalidation still runs inside useRefreshProfile.
    }
  }

  async function handleStartTotp() {
    if (!clerkUser?.createTOTP) {
      void clerk.openUserProfile();
      return;
    }
    setActionError(null);
    setBusyAction("start_totp");
    try {
      const resource = await clerkUser.createTOTP();
      if (!resource.secret || !resource.uri) {
        setActionError(
          "Your authentication session did not return a setup key. Open the Clerk account portal or sign in again to enroll.",
        );
        return;
      }
      setPendingTotp({ secret: resource.secret, uri: resource.uri });
      setTotpCode("");
      setBackupCodes(null);
    } catch (error) {
      setActionError(
        formatClerkErrorMessage(
          error,
          "Could not start authenticator setup. You can also enroll directly in your Clerk account portal.",
        ),
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleVerifyTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!clerkUser?.verifyTOTP) return;
    const normalized = totpCode.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(normalized)) {
      setActionError("Enter the 6-digit verification code from your authenticator app.");
      return;
    }
    setActionError(null);
    setBusyAction("verify_totp");
    try {
      const verified = await clerkUser.verifyTOTP({ code: normalized });
      if (Array.isArray(verified.backupCodes) && verified.backupCodes.length > 0) {
        setBackupCodes(verified.backupCodes);
        setBackupCodesSavedAck(false);
      }
      setPendingTotp(null);
      setTotpCode("");
      await syncSecurityState();
      toast.success("Two-factor authentication is now enabled.");
    } catch (error) {
      setActionError(formatClerkErrorMessage(error, "Verification failed. Please check the code."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateBackupCodes() {
    if (!clerkUser?.createBackupCode) {
      void clerk.openUserProfile();
      return;
    }
    setActionError(null);
    setBusyAction("regen_codes");
    try {
      const result = await clerkUser.createBackupCode();
      setBackupCodes(result.codes);
      setBackupCodesSavedAck(false);
      await syncSecurityState();
      toast.success("New one-time backup codes generated. Save them offline now.");
    } catch (error) {
      setActionError(
        formatClerkErrorMessage(
          error,
          "Could not regenerate backup codes right now. Try re-verifying in your Clerk portal.",
        ),
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDisableTotp() {
    if (dmsRequiresMfa) {
      setActionError(
        "Pause or disable your Dead Man's Switch before removing two-factor authentication.",
      );
      return;
    }
    if (!clerkUser?.disableTOTP) {
      void clerk.openUserProfile();
      return;
    }
    setActionError(null);
    setBusyAction("disable_totp");
    try {
      await reverified(async () => {
        await clerkUser.disableTOTP();
      });
      setDisableConfirmed(false);
      setBackupCodes(null);
      await syncSecurityState();
      toast.success("Authenticator app removed.");
    } catch (error) {
      if (!isReverificationCancelled(error)) {
        setActionError(
          formatClerkErrorMessage(error, "Could not remove two-factor authentication."),
        );
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRevokeOtherSessions() {
    setActionError(null);
    try {
      const result = await reverified(() => revokeOtherSessions.mutateAsync());
      toast.success(
        result.revokedCount > 0
          ? `Signed out ${result.revokedCount} other active ${result.revokedCount === 1 ? "session" : "sessions"}.`
          : "No other active sessions were found.",
      );
    } catch (error) {
      if (!isReverificationCancelled(error)) {
        setActionError(
          error instanceof ApiError
            ? error.message
            : "Could not sign out other sessions right now.",
        );
      }
    }
  }

  function downloadBackupCodes(codes: string[]) {
    const content = [
      "LegacyVault AI — One-Time 2FA Backup Recovery Codes",
      `Generated: ${new Date().toISOString()}`,
      "",
      "Store these codes offline in a secure place. Each code works once.",
      "Never share them with anyone or paste them into AI chats.",
      "",
      ...codes.map((code, index) => `${index + 1}. ${code}`),
      "",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "legacyvault-backup-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {safeReturnTo && (
        <div
          role="region"
          aria-label="Return to Dead Man's Switch setup"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3.5"
        >
          <div className="flex items-start gap-2.5">
            {liveMfaEnabled ? (
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <p className="text-sm font-medium">
                {liveMfaEnabled
                  ? "Two-factor authentication is ready for Dead Man's Switch setup"
                  : "Enable two-factor authentication to activate your Dead Man's Switch"}
              </p>
              <p className="text-xs text-muted-foreground">
                {liveMfaEnabled
                  ? "Your saved Dead Man's Switch draft settings will be restored when you return."
                  : "Finish setting up your authenticator app below, then return — your draft settings are preserved."}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant={liveMfaEnabled ? "default" : "outline"}
            nativeButton={false}
            render={<Link href={safeReturnTo} />}
          >
            <ArrowLeft className="size-3.5" data-icon="inline-start" />
            Return to Dead Man&apos;s Switch
          </Button>
        </div>
      )}

      {providerUnavailable && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span>
              Could not confirm live MFA status with the authentication provider. Sensitive Dead
              Man&apos;s Switch controls fail closed until status reloads.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => void securityStatus.refetch()}>
            <RefreshCw className="size-3.5" data-icon="inline-start" />
            Retry
          </Button>
        </div>
      )}

      {dmsRequiresMfa && !liveMfaEnabled && (
        <div
          role="alert"
          className="flex flex-wrap items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-medium">
              Action required: Dead Man&apos;s Switch ({dmsStatus}) needs two-factor authentication
            </p>
            <p className="text-xs text-muted-foreground">
              Your existing switch remains active and untouched, but configuration changes,
              pause/resume, and escalation cancellation require two-factor authentication. Set up an
              authenticator app below to restore full control.
            </p>
          </div>
        </div>
      )}

      {recoveryHoldUntil && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs"
        >
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>
            A recovery protective hold is active until{" "}
            <strong className="font-medium">{new Date(recoveryHoldUntil).toLocaleString()}</strong>{" "}
            so an accidental release cannot occur while you re-secure two-factor authentication.
          </span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <Card className="glass">
        <CardHeader>
          <CardTitle className="text-base">Two-factor setup &amp; recovery codes</CardTitle>
          <CardDescription>
            Protects Dead Man&apos;s Switch activation, escalation cancellation, and legacy document
            release against stolen passwords or compromised sessions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Smartphone className="size-4 text-muted-foreground" aria-hidden />
                  Authenticator app (TOTP)
                </span>
                <StatusBadge tone={totpEnabled ? "success" : "warning"}>
                  {totpEnabled ? "Enrolled" : "Not set up"}
                </StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                Supported via Google Authenticator, 1Password, Authy, or Microsoft Authenticator.
              </p>
            </div>
            <div className="space-y-1 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <KeyRound className="size-4 text-muted-foreground" aria-hidden />
                  Backup recovery codes
                </span>
                <StatusBadge tone={backupCodeEnabled ? "success" : "neutral"}>
                  {backupCodeEnabled ? "Ready" : "Unavailable"}
                </StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                Single-use 8-character recovery codes generated directly by Clerk; never stored by
                LegacyVault.
              </p>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Note: SMS text-message codes and hardware Passkeys are not enabled on this Clerk
            instance. Use an authenticator app and save your backup recovery codes.
          </p>

          {!liveMfaEnabled && !pendingTotp && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!clerkEnabled || busyAction !== null}
                onClick={() => void handleStartTotp()}
              >
                {busyAction === "start_totp"
                  ? "Starting setup…"
                  : supportsInlineTotp
                    ? "Set up authenticator app here"
                    : "Set up in Clerk portal"}
              </Button>
            </div>
          )}

          {pendingTotp && (
            <form
              onSubmit={(e) => void handleVerifyTotp(e)}
              className="space-y-3 rounded-lg border border-border bg-muted/30 p-3.5"
            >
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Step 1: Add this setup key to your authenticator
                </p>
                <p className="text-xs text-muted-foreground">
                  Copy the setup key below into your authenticator app (or tap the URI link if on
                  mobile), then enter the 6-digit code it displays.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-background p-2.5">
                <code className="flex-1 font-mono text-xs break-all select-all">
                  {formatSecretBlocks(pendingTotp.secret)}
                </code>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(pendingTotp.secret);
                        toast.success("Setup key copied");
                      } catch {
                        toast.error("Copy failed — select and copy the key manually.");
                      }
                    }}
                  >
                    <Copy className="size-3.5" data-icon="inline-start" />
                    Copy key
                  </Button>
                  {pendingTotp.uri.startsWith("otpauth://") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      nativeButton={false}
                      render={<a href={pendingTotp.uri} />}
                    >
                      Open authenticator app
                    </Button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="totp-verify-code" className="text-xs">
                  Step 2: Enter 6-digit verification code
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="totp-verify-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    className="w-40 font-mono"
                  />
                  <Button type="submit" size="sm" disabled={busyAction !== null}>
                    {busyAction === "verify_totp" ? "Verifying…" : "Verify & enable"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setPendingTotp(null);
                      setTotpCode("");
                      setActionError(null);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </form>
          )}

          {backupCodes && backupCodes.length > 0 && (
            <div
              role="region"
              aria-label="Backup recovery codes"
              className="space-y-3 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3.5"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="text-sm font-medium">Save your backup recovery codes now</p>
                  <p className="text-xs text-muted-foreground">
                    Each code can sign you in once if you lose your authenticator device. They are
                    never stored on LegacyVault servers and will disappear once you close this box.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {backupCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded border border-border bg-background px-2 py-1 text-center font-mono text-xs"
                  >
                    {code}
                  </code>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(backupCodes.join("\n"));
                      setBackupCodesSavedAck(true);
                      toast.success("Backup codes copied");
                    } catch {
                      toast.error("Copy failed — download or write down the codes.");
                    }
                  }}
                >
                  <Copy className="size-3.5" data-icon="inline-start" />
                  Copy all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    downloadBackupCodes(backupCodes);
                    setBackupCodesSavedAck(true);
                  }}
                >
                  <Download className="size-3.5" data-icon="inline-start" />
                  Download .txt
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={backupCodesSavedAck ? "default" : "ghost"}
                  onClick={() => setBackupCodes(null)}
                >
                  {backupCodesSavedAck ? "Done" : "Dismiss"}
                </Button>
              </div>
            </div>
          )}

          {liveMfaEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              {supportsBackupCodes && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!clerkEnabled || busyAction !== null}
                  onClick={() => void handleGenerateBackupCodes()}
                >
                  {busyAction === "regen_codes"
                    ? "Generating codes…"
                    : backupCodeEnabled
                      ? "Regenerate backup codes"
                      : "Generate backup codes"}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!clerkEnabled || busyAction !== null}
                onClick={() => void syncSecurityState()}
              >
                <RefreshCw className="size-3.5" data-icon="inline-start" />
                Refresh status
              </Button>
            </div>
          )}

          {totpEnabled && supportsDisableTotp && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Factor removal protection</p>
                  <p className="text-xs text-muted-foreground">
                    {dmsRequiresMfa
                      ? `Blocked while Dead Man's Switch is ${dmsStatus}. Pause or disable your switch first so you cannot lock yourself out of escalation cancellation.`
                      : "Removing your authenticator lowers account protection and will block Dead Man's Switch activation until re-enabled."}
                  </p>
                </div>
                {!dmsRequiresMfa && !disableConfirmed && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyAction !== null}
                    onClick={() => setDisableConfirmed(true)}
                  >
                    Remove authenticator
                  </Button>
                )}
              </div>
              {!dmsRequiresMfa && disableConfirmed && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busyAction !== null}
                    onClick={() => void handleDisableTotp()}
                  >
                    {busyAction === "disable_totp" ? "Removing…" : "Confirm & verify removal"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyAction !== null}
                    onClick={() => setDisableConfirmed(false)}
                  >
                    Keep enabled
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <LifeBuoy className="size-4 text-muted-foreground" aria-hidden />
            Lost access to your authenticator?
          </CardTitle>
          <CardDescription>
            Safe account recovery paths and active-session protection without weakening two-factor
            security.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={recoveryOpen}
              onClick={() => setRecoveryOpen((open) => !open)}
            >
              {recoveryOpen ? "Hide recovery instructions" : "View recovery instructions"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!clerkEnabled || revokeOtherSessions.isPending}
              onClick={() => void handleRevokeOtherSessions()}
            >
              <LogOut className="size-3.5" data-icon="inline-start" />
              {revokeOtherSessions.isPending
                ? "Signing out devices…"
                : "Sign out all other sessions"}
            </Button>
          </div>

          {recoveryOpen && (
            <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3.5 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                How recovery works for your LegacyVault account:
              </p>
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>
                  <strong className="text-foreground">Use a saved Backup Code:</strong> On the
                  sign-in verification screen, select <em>Use another method</em> and enter one of
                  your 8-character single-use backup codes, then set up a new authenticator app
                  right away.
                </li>
                <li>
                  <strong className="text-foreground">No backup codes left?</strong> Email access
                  alone cannot bypass active two-factor authentication, and SMS/Passkey fallback is
                  not enabled on this Clerk instance.
                </li>
                <li>
                  <strong className="text-foreground">Verified administrator recovery hold:</strong>{" "}
                  Contact LegacyVault Support with verified identity details. After an admin
                  verifies ownership and resets 2FA, any active Dead Man&apos;s Switch automatically
                  receives a bounded protective hold (without disabling your switch or triggering
                  release) until you re-enroll an authenticator app and complete fresh verification.
                </li>
                <li>
                  <strong className="text-foreground">Dead Man&apos;s Switch rule:</strong>{" "}
                  Sensitive actions (including cancelling escalation) remain protected by two-factor
                  enrollment and cannot be bypassed by voice commands, beneficiaries, or email
                  links.
                </li>
              </ol>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
