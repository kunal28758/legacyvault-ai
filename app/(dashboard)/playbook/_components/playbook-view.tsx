"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Globe,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ErrorState } from "@/components/shared/error-state";
import { FormField } from "@/components/shared/form-field";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useNow } from "@/hooks/use-now";
import { useProfile, useUpdatePreferences } from "@/hooks/use-profile";
import { ApiError } from "@/lib/client/api-client";
import {
  DIGITAL_ACTION_DESCRIPTIONS,
  DIGITAL_ACTION_LABELS,
  DIGITAL_PLATFORM_PRESETS,
  DIGITAL_WISH_ACTIONS,
  buildLegacyReviewIcs,
  computeReviewStatus,
  readDigitalWishes,
  readReviewSchedule,
  type DigitalPlatformPreset,
  type DigitalWish,
  type DigitalWishAction,
  type ReviewCadenceMonths,
} from "@/lib/client/legacy-tools";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type Filter = "all" | "open" | "done" | DigitalWishAction;

const ACTION_TONE: Record<DigitalWishAction, "danger" | "info" | "warning" | "neutral"> = {
  DELETE: "danger",
  MEMORIALIZE: "info",
  TRANSFER: "warning",
  ARCHIVE: "neutral",
};

function downloadIcs(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Digital Memorialization & Account Closure Playbook + Legacy Review Scheduler.
 *
 * Persisted cleanly inside `users.preferences` (strictly validated by
 * `lib/validators/legacy-tools.validators.ts`) — zero DB migration required.
 */
export function PlaybookView() {
  const profile = useProfile();
  const update = useUpdatePreferences();
  const now = useNow(60_000);

  const [filter, setFilter] = useState<Filter>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [platform, setPlatform] = useState("");
  const [action, setAction] = useState<DigitalWishAction>("TRANSFER");
  const [delegateName, setDelegateName] = useState("");
  const [note, setNote] = useState("");

  const wishes = useMemo(
    () => readDigitalWishes(profile.data?.preferences),
    [profile.data?.preferences],
  );
  const schedule = useMemo(
    () => readReviewSchedule(profile.data?.preferences),
    [profile.data?.preferences],
  );
  const reviewStatus = useMemo(() => computeReviewStatus(schedule, now), [schedule, now]);

  if (profile.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Legacy Planning"
          title="Digital Playbook & Review"
          description="Online account wishes and periodic review reminders."
        />
        <ErrorState
          title="Could not load your playbook"
          description={
            profile.error instanceof ApiError
              ? profile.error.message
              : "Please try again in a moment."
          }
          onRetry={() => void profile.refetch()}
        />
      </div>
    );
  }

  if (profile.isPending || !profile.data) return <PageSkeleton stats={3} />;

  const savePreferences = async (patch: Record<string, unknown>, message: string) => {
    try {
      await update.mutateAsync({
        preferences: { ...(profile.data?.preferences ?? {}), ...patch },
      });
      toast.success(message);
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save changes.");
      return false;
    }
  };

  const openPreset = (preset?: DigitalPlatformPreset) => {
    setPlatform(preset?.platform ?? "");
    setAction(preset?.defaultAction ?? "TRANSFER");
    setDelegateName("");
    setNote(preset?.hint ?? "");
    setDialogOpen(true);
  };

  const handleAddWish = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPlatform = platform.trim();
    if (!cleanPlatform) {
      toast.error("Enter a platform or account name.");
      return;
    }
    const next: DigitalWish[] = [
      ...wishes,
      {
        id: crypto.randomUUID(),
        platform: cleanPlatform,
        action,
        delegateName: delegateName.trim() || null,
        note: note.trim() || null,
        done: false,
      },
    ];
    const ok = await savePreferences({ digitalWishes: next }, `Added ${cleanPlatform} wish`);
    if (ok) setDialogOpen(false);
  };

  const toggleWishDone = (id: string) => {
    const next = wishes.map((w) => (w.id === id ? { ...w, done: !w.done } : w));
    void savePreferences({ digitalWishes: next }, "Playbook updated");
  };

  const removeWish = (id: string) => {
    const next = wishes.filter((w) => w.id !== id);
    void savePreferences({ digitalWishes: next }, "Wish removed");
  };

  const setCadence = (value: string) => {
    const cadenceMonths = (
      Number(value) === 3 ? 3 : Number(value) === 6 ? 6 : 12
    ) as ReviewCadenceMonths;
    void savePreferences(
      { reviewSchedule: { ...schedule, cadenceMonths } },
      `Review reminder set to every ${cadenceMonths} months`,
    );
  };

  const markReviewedToday = () => {
    void savePreferences(
      { reviewSchedule: { ...schedule, lastReviewedAt: new Date().toISOString() } },
      "Legacy plan marked as reviewed today",
    );
  };

  const exportReviewIcs = () => {
    const ics = buildLegacyReviewIcs(schedule, now);
    downloadIcs(ics, `legacyvault-review-${schedule.cadenceMonths}m.ics`);
    toast.success("Calendar reminder downloaded (.ics)");
  };

  const existingPlatforms = new Set(wishes.map((w) => w.platform.toLowerCase()));
  const filtered = wishes.filter((w) => {
    if (filter === "all") return true;
    if (filter === "open") return !w.done;
    if (filter === "done") return w.done;
    return w.action === filter;
  });
  const doneCount = wishes.filter((w) => w.done).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Legacy Planning"
        title="Digital Playbook & Review"
        description="Online account wishes (no passwords) and periodic review reminders."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/emergency-packet" className={cn(buttonVariants({ variant: "outline" }))}>
              <Printer data-icon="inline-start" />
              Emergency Packet
            </Link>
            <Button onClick={() => openPreset()}>
              <Plus data-icon="inline-start" />
              Add account wish
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Digital wishes"
          value={wishes.length}
          hint={wishes.length ? `${doneCount} configured / done` : "Add platforms below"}
          icon={Globe}
          accent="blue"
        />
        <StatCard
          label="Review status"
          value={
            reviewStatus.kind === "ON_TRACK"
              ? `${reviewStatus.daysRemaining}d left`
              : reviewStatus.kind === "DUE_SOON"
                ? `${reviewStatus.daysRemaining}d left`
                : reviewStatus.kind === "OVERDUE"
                  ? "Overdue"
                  : "Not set"
          }
          hint={
            schedule.lastReviewedAt
              ? `Last reviewed ${formatDate(schedule.lastReviewedAt)}`
              : "Mark your first review below"
          }
          icon={CalendarClock}
          accent={
            reviewStatus.kind === "ON_TRACK"
              ? "success"
              : reviewStatus.kind === "OVERDUE"
                ? "danger"
                : "warning"
          }
        />
        <StatCard
          label="Review cadence"
          value={`${schedule.cadenceMonths} mo`}
          hint={
            reviewStatus.nextDueMs
              ? `Next due ${formatDate(new Date(reviewStatus.nextDueMs).toISOString())}`
              : "Export .ics calendar reminder"
          }
          icon={CheckCircle2}
          accent="cyan"
        />
      </div>

      {/* Legacy Review Scheduler */}
      <Card className="border-glass-border glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="size-4 text-primary" aria-hidden />
            Periodic Legacy Review Scheduler
          </CardTitle>
          <CardDescription>
            Review beneficiaries and assets on a schedule and save a calendar reminder.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <label htmlFor="review-cadence" className="text-xs font-medium text-muted-foreground">
                Remind me every
              </label>
              <Select
                value={String(schedule.cadenceMonths)}
                onValueChange={(value) => {
                  if (value) setCadence(value);
                }}
                disabled={update.isPending}
                items={[
                  { value: "3", label: "3 months (Quarterly)" },
                  { value: "6", label: "6 months (Semi-annual)" },
                  { value: "12", label: "12 months (Annual)" },
                ]}
              >
                <SelectTrigger id="review-cadence" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">3 months (Quarterly)</SelectItem>
                  <SelectItem value="6">6 months (Semi-annual)</SelectItem>
                  <SelectItem value="12">12 months (Annual)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="pb-2">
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
                  ? "On track"
                  : reviewStatus.kind === "DUE_SOON"
                    ? "Due soon"
                    : reviewStatus.kind === "OVERDUE"
                      ? `Overdue by ${Math.abs(reviewStatus.daysRemaining ?? 0)}d`
                      : "Not reviewed yet"}
              </StatusBadge>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportReviewIcs}>
              <CalendarPlus data-icon="inline-start" />
              Download .ics reminder
            </Button>
            <Button onClick={markReviewedToday} disabled={update.isPending}>
              <CheckCircle2 data-icon="inline-start" />
              Mark reviewed today
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Safety reminder */}
      <Alert className="border-warning/35 bg-warning/10">
        <AlertTriangle className="size-4 text-warning" aria-hidden />
        <AlertDescription>
          Record <strong>what</strong> happens and <strong>who</strong> handles it — never add
          passwords, PINs, or seed phrases.
        </AlertDescription>
      </Alert>

      {/* Quick Presets */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-medium text-muted-foreground">Quick-add common platforms</h2>
        <div className="flex flex-wrap gap-2">
          {DIGITAL_PLATFORM_PRESETS.map((preset) => {
            const added = existingPlatforms.has(preset.platform.toLowerCase());
            return (
              <Button
                key={preset.platform}
                type="button"
                variant={added ? "secondary" : "outline"}
                size="sm"
                onClick={() => openPreset(preset)}
              >
                {added ? (
                  <CheckCircle2 className="size-3.5 text-success" aria-hidden />
                ) : (
                  <Plus className="size-3.5" aria-hidden />
                )}
                {preset.platform}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Wishes list */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-medium">Your digital account wishes</h2>
          {wishes.length > 0 && (
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="open">Pending</TabsTrigger>
                <TabsTrigger value="done">Done</TabsTrigger>
                {DIGITAL_WISH_ACTIONS.map((a) => (
                  <TabsTrigger key={a} value={a}>
                    {DIGITAL_ACTION_LABELS[a]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </div>

        {wishes.length === 0 ? (
          <Card className="border-glass-border glass">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Globe className="size-8 text-primary" aria-hidden />
              <div className="space-y-1">
                <p className="text-base font-medium">No digital wishes recorded yet</p>
                <p className="max-w-md text-sm text-muted-foreground">
                  Pick a platform above to set delete, memorialize, transfer, or archive wishes.
                </p>
              </div>
              <Button onClick={() => openPreset()}>
                <Plus data-icon="inline-start" />
                Add your first wish
              </Button>
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <p className="rounded-xl border border-glass-border bg-surface/40 p-6 text-center text-sm text-muted-foreground">
            No wishes match this filter.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filtered.map((wish) => (
              <Card key={wish.id} className="border-glass-border glass">
                <CardContent className="flex items-start justify-between gap-3 p-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => toggleWishDone(wish.id)}
                      aria-label={
                        wish.done
                          ? `Mark ${wish.platform} pending`
                          : `Mark ${wish.platform} configured`
                      }
                      className="mt-0.5 shrink-0 rounded-full text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {wish.done ? (
                        <CheckCircle2 className="size-5 text-success" aria-hidden />
                      ) : (
                        <Circle className="size-5" aria-hidden />
                      )}
                    </button>
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={cn(
                            "text-sm font-medium",
                            wish.done && "line-through opacity-75",
                          )}
                        >
                          {wish.platform}
                        </p>
                        <StatusBadge tone={ACTION_TONE[wish.action]}>
                          {DIGITAL_ACTION_LABELS[wish.action]}
                        </StatusBadge>
                      </div>
                      {wish.delegateName && (
                        <p className="text-xs text-muted-foreground">
                          Point person: <span className="text-foreground">{wish.delegateName}</span>
                        </p>
                      )}
                      {wish.note && (
                        <p className="text-xs leading-5 text-muted-foreground">{wish.note}</p>
                      )}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${wish.platform} wish`}
                    onClick={() => removeWish(wish.id)}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Add Wish Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add digital account wish</DialogTitle>
            <DialogDescription>
              Wishes only — never enter passwords or seed phrases.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleAddWish(e)} className="space-y-4">
            <FormField label="Platform or service" required>
              {(field) => (
                <Input
                  {...field}
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Google / Gmail, Instagram, Domain registrar"
                />
              )}
            </FormField>
            <FormField label="What should happen?" hint={DIGITAL_ACTION_DESCRIPTIONS[action]}>
              {(field) => (
                <Select
                  value={action}
                  onValueChange={(v) => {
                    if (v) setAction(v as DigitalWishAction);
                  }}
                  items={DIGITAL_WISH_ACTIONS.map((opt) => ({
                    value: opt,
                    label: DIGITAL_ACTION_LABELS[opt],
                  }))}
                >
                  <SelectTrigger id={field.id} aria-describedby={field["aria-describedby"]}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DIGITAL_WISH_ACTIONS.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {DIGITAL_ACTION_LABELS[opt]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField label="Designated contact" optional>
              {(field) => (
                <Input
                  {...field}
                  value={delegateName}
                  onChange={(e) => setDelegateName(e.target.value)}
                  maxLength={100}
                  placeholder="e.g. Spouse, brother, or executor"
                />
              )}
            </FormField>
            <FormField label="Non-secret instruction" optional>
              {(field) => (
                <Input
                  {...field}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  placeholder="e.g. Export photos before closing"
                />
              )}
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={update.isPending}>
                {update.isPending ? "Saving…" : "Save wish"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
