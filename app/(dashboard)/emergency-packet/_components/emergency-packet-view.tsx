"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileText,
  Globe,
  KeyRound,
  Printer,
  Save,
  ShieldCheck,
  Siren,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/shared/brand-logo";
import { ErrorState } from "@/components/shared/error-state";
import { FormField } from "@/components/shared/form-field";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useLegacyState } from "@/hooks/use-legacy-snapshot";
import { useNow } from "@/hooks/use-now";
import { useProfile, useUpdatePreferences } from "@/hooks/use-profile";
import { ASSET_KIND_META } from "@/lib/assets/meta";
import { ApiError } from "@/lib/client/api-client";
import {
  DIGITAL_ACTION_LABELS,
  computeReviewStatus,
  readDigitalWishes,
  readEmergencyPacket,
  readReviewSchedule,
  type EmergencyPacketNotes,
} from "@/lib/client/legacy-tools";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/types/document-profile";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * First 48 Hours — Family Emergency Packet ("ICE Card").
 *
 * Strictly no-secrets: never displays encrypted account numbers, policy
 * numbers, credentials, recovery info, or document contents. Designed to print
 * cleanly onto light paper using `@media print` rules in `app/globals.css`.
 */
export function EmergencyPacketView() {
  const profile = useProfile();
  const legacy = useLegacyState();
  const update = useUpdatePreferences();
  const now = useNow(60_000);

  const [draft, setDraft] = useState<EmergencyPacketNotes | null>(null);

  if (profile.isError || legacy.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Emergency"
          title="Family Emergency Packet"
          description="A printable, no-secrets action guide for your family's first 48 hours."
        />
        <ErrorState
          title="Could not load your emergency packet"
          description={
            profile.error instanceof ApiError
              ? profile.error.message
              : "Please try again in a moment."
          }
          onRetry={() => {
            void profile.refetch();
            legacy.refetch();
          }}
        />
      </div>
    );
  }

  if (profile.isPending || !profile.data || !legacy.state) {
    return <PageSkeleton stats={0} />;
  }

  const saved = readEmergencyPacket(profile.data.preferences);
  const current = draft ?? saved;
  const dirty =
    draft !== null &&
    (draft.firstStepsNote !== saved.firstStepsNote ||
      draft.keyContactsNote !== saved.keyContactsNote ||
      draft.documentLocationsNote !== saved.documentLocationsNote ||
      draft.executorNote !== saved.executorNote);

  const wishes = readDigitalWishes(profile.data.preferences);
  const schedule = readReviewSchedule(profile.data.preferences);
  const reviewStatus = computeReviewStatus(schedule, now);

  const { beneficiaries, assets, documents, dms, emergency } = legacy.state.records;
  const trustedIds = new Set((dms?.contacts ?? []).map((c) => c.beneficiaryId));
  const emergencyIds = new Set((emergency?.contacts ?? []).map((c) => c.beneficiaryId));

  const keyPeople = beneficiaries.filter(
    (b) => trustedIds.has(b.id) || emergencyIds.has(b.id) || b.roles.assignmentCount > 0,
  );
  const assetGroups = [
    { kind: "FINANCIAL_ASSET" as const, label: "Financial institutions & accounts" },
    { kind: "PHYSICAL_ASSET" as const, label: "Physical property & valuables" },
    { kind: "DIGITAL_ASSET" as const, label: "Digital platforms & services" },
  ];

  const updateField = (key: Exclude<keyof EmergencyPacketNotes, "updatedAt">, value: string) => {
    setDraft({ ...current, [key]: value });
  };

  const handleSave = async () => {
    try {
      await update.mutateAsync({
        preferences: {
          ...(profile.data?.preferences ?? {}),
          emergencyPacket: {
            firstStepsNote: current.firstStepsNote.trim(),
            keyContactsNote: current.keyContactsNote.trim(),
            documentLocationsNote: current.documentLocationsNote.trim(),
            executorNote: current.executorNote.trim(),
            updatedAt: new Date().toISOString(),
          },
        },
      });
      setDraft(null);
      toast.success("Emergency packet notes saved");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save emergency packet notes.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          eyebrow="Emergency"
          title="Family Emergency Packet"
          description="A printable, no-secrets 'First 48 Hours' guide so your family knows who to call, where originals live, and how to open LegacyVault."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {dirty && (
                <Button onClick={() => void handleSave()} disabled={update.isPending}>
                  <Save data-icon="inline-start" />
                  {update.isPending ? "Saving…" : "Save notes"}
                </Button>
              )}
              <Button variant={dirty ? "outline" : "default"} onClick={() => window.print()}>
                <Printer data-icon="inline-start" />
                Print / Save PDF
              </Button>
            </div>
          }
        />
      </div>

      <Alert className="no-print border-warning/35 bg-warning/10">
        <AlertTriangle className="size-4 text-warning" aria-hidden />
        <AlertTitle>No-secrets safety rule</AlertTitle>
        <AlertDescription>
          This sheet is meant to be shared or kept in a safe. Encrypted account numbers, policy
          numbers, credentials, and document files are automatically excluded. Never type passwords,
          PINs, OTPs, or recovery seed phrases in the notes below.
        </AlertDescription>
      </Alert>

      {/* Print-only executive header */}
      <div className="hidden border-b border-border pb-4 print:block">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BrandMark className="size-7" />
            <div>
              <h1 className="font-heading text-xl font-bold">
                LegacyVault AI — Family Emergency Packet
              </h1>
              <p className="text-xs text-muted-foreground">
                First 48 Hours guide · No passwords, PINs, or account numbers included
              </p>
            </div>
          </div>
          <p className="text-right text-xs text-muted-foreground">
            Prepared for: <strong className="text-foreground">{profile.data.name}</strong>
            <br />
            Printed: {formatDate(new Date(now).toISOString())}
          </p>
        </div>
      </div>

      {/* Overview strip */}
      <Card className="border-glass-border glass">
        <CardContent className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Vault owner</p>
            <p className="text-sm font-medium">{profile.data.name}</p>
            <p className="truncate text-xs text-muted-foreground">{profile.data.email}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Phone / Alternate email</p>
            <p className="text-sm font-medium">{profile.data.phone ?? "Not recorded"}</p>
            <p className="truncate text-xs text-muted-foreground">
              {profile.data.alternateEmail ?? "No alternate email"}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Last plan review</p>
            <p className="text-sm font-medium">
              {schedule.lastReviewedAt ? formatDate(schedule.lastReviewedAt) : "Not marked yet"}
            </p>
            <StatusBadge
              tone={
                reviewStatus.kind === "ON_TRACK"
                  ? "success"
                  : reviewStatus.kind === "OVERDUE"
                    ? "danger"
                    : "warning"
              }
            >
              {reviewStatus.kind === "ON_TRACK"
                ? `Due in ${reviewStatus.daysRemaining}d`
                : reviewStatus.kind === "DUE_SOON"
                  ? `Review due soon (${reviewStatus.daysRemaining}d)`
                  : reviewStatus.kind === "OVERDUE"
                    ? "Review overdue"
                    : "Schedule review"}
            </StatusBadge>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Protection status</p>
            <p className="text-sm font-medium">
              {dms?.status === "ACTIVE"
                ? `Dead Man's Switch active (${dms.checkInFrequencyDays}d)`
                : dms?.status
                  ? `Switch: ${dms.status.toLowerCase()}`
                  : "Switch not set up"}
            </p>
            <p className="text-xs text-muted-foreground">
              {emergency?.contacts.length ?? 0} emergency contact
              {(emergency?.contacts.length ?? 0) === 1 ? "" : "s"}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Editable owner notes (print shows filled content cleanly) */}
      <Card className="border-glass-border glass">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Siren className="size-4 text-primary" aria-hidden />
              First 48 hours instructions &amp; key notes
            </CardTitle>
            <CardDescription>
              Non-secret guidance written by you for your spouse, family, or executor.
            </CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => void handleSave()}
            disabled={!dirty || update.isPending}
            className="no-print shrink-0"
          >
            <Save data-icon="inline-start" />
            {update.isPending ? "Saving…" : dirty ? "Save notes" : "Saved"}
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <FormField label="First 48 hours — who to call first" hint="No passwords or OTPs">
            {(field) => (
              <>
                <Textarea
                  {...field}
                  value={current.firstStepsNote}
                  onChange={(e) => updateField("firstStepsNote", e.target.value)}
                  rows={4}
                  maxLength={1500}
                  placeholder="e.g. Call my spouse first, then inform CA Ramesh and my brother. Open your LegacyVault access email link to see assigned records."
                  className="print:hidden"
                />
                <p className="hidden rounded-md border border-border p-3 text-sm whitespace-pre-wrap print:block">
                  {current.firstStepsNote || "Not provided yet."}
                </p>
              </>
            )}
          </FormField>

          <FormField
            label="Where physical originals live"
            hint="Locations only, no PINs/locker keys"
          >
            {(field) => (
              <>
                <Textarea
                  {...field}
                  value={current.documentLocationsNote}
                  onChange={(e) => updateField("documentLocationsNote", e.target.value)}
                  rows={4}
                  maxLength={1200}
                  placeholder="e.g. Blue folder in bedroom cupboard (birth/marriage certs), signed will copy with lawyer, property deeds in home bank locker."
                  className="print:hidden"
                />
                <p className="hidden rounded-md border border-border p-3 text-sm whitespace-pre-wrap print:block">
                  {current.documentLocationsNote || "Not provided yet."}
                </p>
              </>
            )}
          </FormField>

          <FormField label="Lawyer, CA, doctor & key contacts" hint="Names, firms & phone numbers">
            {(field) => (
              <>
                <Textarea
                  {...field}
                  value={current.keyContactsNote}
                  onChange={(e) => updateField("keyContactsNote", e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="e.g. Family CA: Priya Sharma (+91 ...), Estate Lawyer: Advocate Verma, Insurance Advisor: ..."
                  className="print:hidden"
                />
                <p className="hidden rounded-md border border-border p-3 text-sm whitespace-pre-wrap print:block">
                  {current.keyContactsNote || "Not provided yet."}
                </p>
              </>
            )}
          </FormField>

          <FormField
            label="Note for executor / trusted contacts"
            hint="Additional wishes or practical reminders"
          >
            {(field) => (
              <>
                <Textarea
                  {...field}
                  value={current.executorNote}
                  onChange={(e) => updateField("executorNote", e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="e.g. Monthly EMIs and utility autopays run from primary salary bank. Check Documents → Insurance for policy claim instructions."
                  className="print:hidden"
                />
                <p className="hidden rounded-md border border-border p-3 text-sm whitespace-pre-wrap print:block">
                  {current.executorNote || "Not provided yet."}
                </p>
              </>
            )}
          </FormField>
        </CardContent>
      </Card>

      {/* Auto-populated Key People */}
      <Card className="border-glass-border glass">
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" aria-hidden />
              Key people &amp; trusted contacts
            </CardTitle>
            <CardDescription>
              Automatically listed from your beneficiaries, Dead Man&apos;s Switch, and emergency
              access settings.
            </CardDescription>
          </div>
          <Link
            href="/beneficiaries"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "no-print shrink-0")}
          >
            Manage
            <ArrowRight data-icon="inline-end" />
          </Link>
        </CardHeader>
        <CardContent>
          {keyPeople.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No beneficiaries or trusted contacts added yet. Add them in Beneficiaries so they
              appear here automatically.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {keyPeople.map((person) => (
                <div
                  key={person.id}
                  className="rounded-xl border border-glass-border bg-surface/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">
                      {person.name}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({person.relationship})
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {trustedIds.has(person.id) && <StatusBadge tone="info">Trusted</StatusBadge>}
                      {emergencyIds.has(person.id) && (
                        <StatusBadge tone="warning">Emergency</StatusBadge>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {person.email}
                    {person.phone ? ` · ${person.phone}` : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Auto-populated Asset & Institution Directory (NO secrets) */}
      <Card className="border-glass-border glass">
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wallet className="size-4 text-primary" aria-hidden />
              Asset institutions &amp; locations (no account numbers)
            </CardTitle>
            <CardDescription>
              High-level directory showing where records exist so nothing is missed during claims.
            </CardDescription>
          </div>
          <Link
            href="/assets"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "no-print shrink-0")}
          >
            Open vault
            <ArrowRight data-icon="inline-end" />
          </Link>
        </CardHeader>
        <CardContent className="space-y-4">
          {assets.length === 0 ? (
            <p className="text-sm text-muted-foreground">No assets recorded yet.</p>
          ) : (
            assetGroups.map(({ kind, label }) => {
              const subset = assets.filter((item) => item.asset.kind === kind);
              if (subset.length === 0) return null;
              return (
                <div key={kind} className="space-y-2">
                  <h3 className="text-xs font-medium text-muted-foreground">
                    {label} ({ASSET_KIND_META[kind].label} · {subset.length})
                  </h3>
                  <ul className="divide-y divide-glass-border rounded-xl border border-glass-border">
                    {subset.map(({ asset, assignments }) => {
                      const where =
                        asset.kind === "FINANCIAL_ASSET"
                          ? asset.institution
                          : asset.kind === "PHYSICAL_ASSET"
                            ? asset.location
                            : asset.platform;
                      return (
                        <li
                          key={asset.id}
                          className="flex flex-col gap-1 px-3.5 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <span className="font-medium">{asset.name}</span>
                            {where && <span className="text-muted-foreground"> · {where}</span>}
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {assignments.length
                              ? `Assigned: ${assignments.map((a) => a.beneficiaryName).join(", ")}`
                              : "No beneficiary assigned"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Auto-populated Important Document Index + Digital Wishes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-glass-border glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4 text-primary" aria-hidden />
              Document vault index
            </CardTitle>
            <CardDescription>
              Titles only — encrypted files stay private inside LegacyVault.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">No documents uploaded yet.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {documents.slice(0, 20).map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-glass-border/70 px-3 py-2"
                  >
                    <span className="truncate font-medium">{doc.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {doc.profile?.category
                        ? DOCUMENT_CATEGORY_LABELS[doc.profile.category]
                        : "Document"}
                    </span>
                  </li>
                ))}
                {documents.length > 20 && (
                  <li className="pt-1 text-xs text-muted-foreground">
                    + {documents.length - 20} more document(s) inside the vault.
                  </li>
                )}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="border-glass-border glass">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe className="size-4 text-primary" aria-hidden />
                Digital account wishes
              </CardTitle>
              <CardDescription>Synced from your Digital Memorialization Playbook.</CardDescription>
            </div>
            <Link
              href="/playbook"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "no-print shrink-0")}
            >
              Edit
              <ArrowRight data-icon="inline-end" />
            </Link>
          </CardHeader>
          <CardContent>
            {wishes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No digital account wishes recorded yet. Add platforms like Google, Apple ID, or
                Instagram in the Digital Playbook.
              </p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {wishes.map((wish) => (
                  <li
                    key={wish.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-glass-border/70 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{wish.platform}</p>
                      {wish.delegateName && (
                        <p className="truncate text-xs text-muted-foreground">
                          Contact: {wish.delegateName}
                        </p>
                      )}
                    </div>
                    <StatusBadge tone={wish.done ? "success" : "info"}>
                      {DIGITAL_ACTION_LABELS[wish.action]}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* How to access LegacyVault */}
      <Card className="border-glass-border glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-primary" aria-hidden />
            How your family opens LegacyVault AI
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 text-sm sm:grid-cols-3">
            {[
              {
                icon: ShieldCheck,
                title: "1. Wait for or request access",
                body: "Emergency contacts can request access using the official link emailed to them, or wait for the Dead Man's Switch release.",
              },
              {
                icon: CheckCircle2,
                title: "2. Verify by email OTP",
                body: "Recipients never need a LegacyVault password or account — only the email address listed in this packet.",
              },
              {
                icon: CalendarClock,
                title: "3. Open the read-only portal",
                body: "The /access link opens only the records assigned to that person, in English, Hindi, or Hinglish.",
              },
            ].map((step) => (
              <li
                key={step.title}
                className="rounded-xl border border-glass-border bg-surface/60 p-3.5"
              >
                <div className="mb-1.5 flex items-center gap-2 font-medium">
                  <step.icon className="size-4 text-primary" aria-hidden />
                  <span>{step.title}</span>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
