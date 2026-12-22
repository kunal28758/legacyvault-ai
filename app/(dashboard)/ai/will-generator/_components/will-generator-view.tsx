"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCheck2,
  History,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { AiDisclaimer, AiGeneratedLabel } from "@/components/ai/ai-disclaimer";
import { VoiceInputButton } from "@/components/ai/voice-input-button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAIAvailability } from "@/hooks/use-ai";
import { useNow } from "@/hooks/use-now";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import {
  useConfirmWillDraft,
  useExportWillDraftPdf,
  useGenerateWillDraft,
  useRegenerateWillDraft,
  useSaveWillDraftEdit,
  useWillDraft,
  useWillDrafts,
} from "@/hooks/use-will-generator";
import { ApiError } from "@/lib/client/api-client";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { WillDraftDetail } from "@/lib/types/will-generator";

interface EditableDraftState {
  draftId: string;
  versionId: string;
  title: string;
  preamble: string;
  sections: {
    id: string;
    heading: string;
    body: string;
    confidence: "high" | "medium" | "low";
    notes: string;
  }[];
}

function buildEditableState(detail: WillDraftDetail): EditableDraftState | null {
  const version = detail.currentVersion;
  if (!version) return null;
  return {
    draftId: detail.id,
    versionId: version.id,
    title: version.content.title,
    preamble: version.content.preamble,
    sections: version.content.sections.map((s) => ({
      id: s.id,
      heading: s.heading,
      body: s.body,
      confidence: s.confidence,
      notes: s.notes ?? "",
    })),
  };
}

export function WillGeneratorView() {
  const searchParams = useSearchParams();
  const requestedDraftId = searchParams.get("draftId");
  const availability = useAIAvailability();
  const draftsQuery = useWillDrafts();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = selectedId ?? requestedDraftId ?? draftsQuery.data?.items[0]?.id ?? null;
  const detailQuery = useWillDraft(activeId);

  const [nlInput, setNlInput] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [regenInstructions, setRegenInstructions] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const generateDraft = useGenerateWillDraft();
  const saveEdit = useSaveWillDraftEdit(activeId);
  const regenerateDraft = useRegenerateWillDraft(activeId);
  const confirmDraft = useConfirmWillDraft(activeId);
  const exportPdf = useExportWillDraftPdf();
  const reverified = useReverifiedAction();
  const now = useNow();

  const detail = detailQuery.data ?? null;
  const [editing, setEditing] = useState<EditableDraftState | null>(null);
  const currentEditor =
    editing &&
    detail?.currentVersion &&
    editing.draftId === detail.id &&
    editing.versionId === detail.currentVersion.id
      ? editing
      : detail
        ? buildEditableState(detail)
        : null;

  const configured = availability.data?.configured ?? false;
  const isLocked = detail ? !["DRAFT", "PENDING_CONFIRMATION"].includes(detail.status) : false;

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault();
    try {
      const created = await generateDraft.mutateAsync({
        input: nlInput,
        instructions: "",
        jurisdiction,
      });
      setSelectedId(created.id);
      setEditing(buildEditableState(created));
      toast.success("AI will draft generated for your review");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not generate a will draft.");
    }
  }

  async function handleSaveEdits() {
    if (!currentEditor) return;
    try {
      const updated = await saveEdit.mutateAsync({
        title: currentEditor.title,
        preamble: currentEditor.preamble,
        sections: currentEditor.sections,
      });
      setEditing(buildEditableState(updated));
      toast.success("Saved your edited draft version");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not save edits.");
    }
  }

  async function handleRegenerate() {
    if (!activeId) return;
    try {
      const updated = await regenerateDraft.mutateAsync({
        instructions: regenInstructions,
        jurisdiction,
      });
      setEditing(buildEditableState(updated));
      setRegenInstructions("");
      toast.success("Regenerated draft version");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not regenerate draft.");
    }
  }

  async function handleConfirm() {
    if (!detail?.currentVersion) return;
    const versionId = detail.currentVersion.id;
    try {
      const updated = await reverified(() => confirmDraft.mutateAsync(versionId));
      setEditing(buildEditableState(updated));
      setConfirmOpen(false);
      toast.success("Draft confirmed and locked as an authoritative record");
    } catch (error) {
      if (!isReverificationCancelled(error)) {
        toast.error(error instanceof ApiError ? error.message : "Could not confirm this draft.");
      }
    }
  }

  async function handleExportPdf() {
    if (!activeId) return;
    setExporting(true);
    try {
      await exportPdf(activeId);
      toast.success("Draft Will PDF downloaded");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not export PDF.");
    } finally {
      setExporting(false);
    }
  }

  function appendClause(clause: { title: string; clauseText: string }) {
    if (!currentEditor || isLocked) return;
    setEditing({
      ...currentEditor,
      sections: [
        ...currentEditor.sections,
        {
          id: `clause-${currentEditor.sections.length + 1}-${clause.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 24)}`,
          heading: clause.title,
          body: clause.clauseText,
          confidence: "medium",
          notes: "Added from AI suggested clause — review before confirming.",
        },
      ],
    });
    toast.success(`Added "${clause.title}" to your draft editor`);
  }

  if (draftsQuery.isPending) return <PageSkeleton stats={0} />;

  const drafts = draftsQuery.data?.items ?? [];
  const currentContent = detail?.currentVersion?.content;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence"
        title="AI Will Studio"
        description="Draft structured will clauses from your LegacyVault records and plain-English wishes. Every AI draft requires your review and explicit confirmation."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" nativeButton={false} render={<Link href="/ai" />}>
              <ArrowLeft data-icon="inline-start" />
              Back to Copilot
            </Button>
            <Button variant="outline" nativeButton={false} render={<Link href="/legacy-plan" />}>
              My Will
            </Button>
          </div>
        }
      />

      <AiDisclaimer />

      {!configured && !availability.isPending && (
        <Alert>
          <ShieldAlert className="size-4" />
          <AlertTitle>AI provider not configured</AlertTitle>
          <AlertDescription>
            Add an OpenAI, Gemini, or fallback AI key in your environment to generate new drafts.
            Existing encrypted drafts remain viewable and exportable below.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="glass border-gradient-ai">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 text-brand-purple" aria-hidden />
                Generate a new draft
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleGenerate} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="will-jurisdiction">Jurisdiction (optional)</Label>
                  <Input
                    id="will-jurisdiction"
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value)}
                    placeholder="e.g. Maharashtra, India / California, US"
                    maxLength={120}
                    disabled={!configured || generateDraft.isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="will-nl-input">Your wishes in plain language</Label>
                    <VoiceInputButton
                      disabled={!configured || generateDraft.isPending}
                      allowLanguageSwitch
                      label="Dictate your wishes"
                      onTranscript={(spoken) =>
                        setNlInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                      }
                    />
                  </div>
                  <Textarea
                    id="will-nl-input"
                    rows={5}
                    maxLength={5000}
                    value={nlInput}
                    onChange={(e) => setNlInput(e.target.value)}
                    placeholder="Describe how you want your assets distributed, guardianship preferences, or special requests. We automatically include your recorded beneficiaries and asset names."
                    disabled={!configured || generateDraft.isPending}
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={!configured || generateDraft.isPending}
                >
                  <Sparkles data-icon="inline-start" />
                  {generateDraft.isPending ? "Drafting your will…" : "Generate AI draft"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="glass">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="size-4 text-muted-foreground" aria-hidden />
                Your AI drafts ({drafts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {drafts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No AI will drafts created yet.</p>
              ) : (
                <ul className="space-y-2">
                  {drafts.map((item) => {
                    const selected = item.id === activeId;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                            setEditing(null);
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition-colors ${
                            selected
                              ? "border-primary bg-primary/10"
                              : "border-border hover:bg-muted/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium">{item.title}</span>
                            <StatusBadge
                              tone={
                                item.status === "CONFIRMED"
                                  ? "success"
                                  : item.status === "SUPERSEDED"
                                    ? "neutral"
                                    : "info"
                              }
                            >
                              {item.status === "CONFIRMED"
                                ? "Confirmed"
                                : item.status === "SUPERSEDED"
                                  ? "Superseded"
                                  : "Draft"}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {item.versionCount} version{item.versionCount === 1 ? "" : "s"} ·{" "}
                            {formatRelative(item.updatedAt, now)}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {!detail || !currentEditor || !currentContent ? (
            <EmptyState
              icon={Sparkles}
              title="No AI will draft selected"
              description="Describe your wishes on the left and click Generate AI draft. Your beneficiaries, asset titles, and legacy plan details are combined automatically."
            />
          ) : (
            <>
              <Card className="glass">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <AiGeneratedLabel />
                      <StatusBadge tone={detail.status === "CONFIRMED" ? "success" : "warning"}>
                        {detail.status === "CONFIRMED"
                          ? "Confirmed record"
                          : "Pending owner confirmation"}
                      </StatusBadge>
                      <span className="text-xs text-muted-foreground">
                        Version {detail.currentVersion?.versionNumber ?? 1} ·{" "}
                        {detail.currentVersion?.createdBy === "USER" ? "Owner edited" : "AI"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Updated {formatDateTime(detail.updatedAt)}
                      {detail.confirmedAt
                        ? ` · Confirmed ${formatDateTime(detail.confirmedAt)}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={exporting}
                      onClick={() => void handleExportPdf()}
                    >
                      <Download data-icon="inline-start" />
                      {exporting ? "Exporting…" : "Export PDF"}
                    </Button>
                    {!isLocked && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={saveEdit.isPending}
                          onClick={() => void handleSaveEdits()}
                        >
                          <Save data-icon="inline-start" />
                          {saveEdit.isPending ? "Saving…" : "Save edits"}
                        </Button>
                        <Button
                          size="sm"
                          disabled={confirmDraft.isPending}
                          onClick={() => setConfirmOpen(true)}
                        >
                          <FileCheck2 data-icon="inline-start" />
                          Confirm &amp; lock
                        </Button>
                      </>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-title">Document title</Label>
                    <Input
                      id="draft-title"
                      value={currentEditor.title}
                      disabled={isLocked}
                      onChange={(e) => setEditing({ ...currentEditor, title: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-preamble">Preamble</Label>
                    <Textarea
                      id="draft-preamble"
                      rows={3}
                      value={currentEditor.preamble}
                      disabled={isLocked}
                      onChange={(e) => setEditing({ ...currentEditor, preamble: e.target.value })}
                    />
                  </div>

                  <div className="space-y-3">
                    {currentEditor.sections.map((section, idx) => (
                      <div
                        key={section.id}
                        className="space-y-2 rounded-xl border border-border p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Input
                            aria-label={`Section ${idx + 1} heading`}
                            value={section.heading}
                            disabled={isLocked}
                            className="max-w-md font-medium"
                            onChange={(e) => {
                              const next = [...currentEditor.sections];
                              next[idx] = { ...section, heading: e.target.value };
                              setEditing({ ...currentEditor, sections: next });
                            }}
                          />
                          <StatusBadge
                            tone={
                              section.confidence === "high"
                                ? "success"
                                : section.confidence === "medium"
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {section.confidence} confidence
                          </StatusBadge>
                        </div>
                        <Textarea
                          aria-label={`Section ${idx + 1} content`}
                          rows={4}
                          value={section.body}
                          disabled={isLocked}
                          onChange={(e) => {
                            const next = [...currentEditor.sections];
                            next[idx] = { ...section, body: e.target.value };
                            setEditing({ ...currentEditor, sections: next });
                          }}
                        />
                        {section.notes ? (
                          <p className="text-xs text-muted-foreground">{section.notes}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-2">
                <Card className="glass">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Consistency &amp; missing details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    {currentContent.consistencyChecks.map((item, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        {item.status === "ok" ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                        ) : (
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                        )}
                        <span>{item.message}</span>
                      </div>
                    ))}
                    {currentContent.missingInformation.length > 0 && (
                      <div className="space-y-1 border-t border-border pt-2">
                        <p className="text-xs font-medium text-muted-foreground">
                          Missing or recommended to check:
                        </p>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                          {currentContent.missingInformation.map((missing, idx) => (
                            <li key={idx}>{missing}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="glass">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Suggested clauses &amp; regenerate</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {currentContent.suggestedClauses.length > 0 ? (
                      <ul className="space-y-2">
                        {currentContent.suggestedClauses.map((clause, idx) => (
                          <li key={idx} className="rounded-lg border border-border p-2.5 text-xs">
                            <p className="font-medium">{clause.title}</p>
                            <p className="mt-0.5 text-muted-foreground">{clause.rationale}</p>
                            {!isLocked && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="mt-1.5 h-7 px-2 text-xs"
                                onClick={() => appendClause(clause)}
                              >
                                <Plus data-icon="inline-start" />
                                Add to draft
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">No extra clauses suggested.</p>
                    )}

                    {!isLocked && (
                      <div className="space-y-2 border-t border-border pt-3">
                        <Label htmlFor="regen-instructions" className="text-xs">
                          Revision instructions
                        </Label>
                        <Textarea
                          id="regen-instructions"
                          rows={2}
                          value={regenInstructions}
                          onChange={(e) => setRegenInstructions(e.target.value)}
                          placeholder="e.g. Make the digital asset instructions more specific"
                          disabled={!configured || regenerateDraft.isPending}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          disabled={!configured || regenerateDraft.isPending}
                          onClick={() => void handleRegenerate()}
                        >
                          <RefreshCw data-icon="inline-start" />
                          {regenerateDraft.isPending ? "Regenerating…" : "Regenerate AI version"}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm & lock this AI will draft?"
        description="Confirmation marks this version as your approved AI draft and supersedes any earlier confirmed AI will draft. It remains informational and should be reviewed with legal counsel before signing."
        confirmLabel="Confirm draft"
        requiresReverification
        onConfirm={handleConfirm}
      />
    </div>
  );
}
