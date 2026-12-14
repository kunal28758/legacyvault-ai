"use client";

import { useId, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DIGITAL_CATEGORIES, FINANCIAL_CATEGORIES, PHYSICAL_CATEGORIES } from "@/lib/assets/meta";
import { ApiError, apiClient } from "@/lib/client/api-client";
import { downloadFile } from "@/lib/client/download";
import type { CopilotCommandKind, CopilotCommandResult } from "@/lib/types/ai";
import type { Asset } from "@/lib/types/asset";
import type { BeneficiaryWithRoles } from "@/lib/types/beneficiary";
import type { WillDraftDetail } from "@/lib/types/will-generator";
import { CURRENCIES } from "@/lib/validators/asset.validators";
import { RELATIONSHIPS, createBeneficiarySchema } from "@/lib/validators/beneficiary.validators";

interface CopilotActionCardProps {
  plan: CopilotCommandResult;
  onNavigate?: (route: string) => void;
  onExecuted?: (kind: CopilotCommandKind) => void;
  onSelectChip?: (chip: string) => void;
}

type ExecutionReceipt =
  | { kind: "generate_will_draft"; draftId: string; title: string; versionNumber: number }
  | { kind: "create_beneficiary"; id: string; name: string; invitationEmailSent: boolean }
  | {
      kind: "create_asset";
      assetType: "financial" | "physical" | "digital";
      id: string;
      name: string;
    }
  | { kind: "dms_check_in"; nextCheckInAt: string | null };

const CATEGORY_OPTIONS = {
  financial: FINANCIAL_CATEGORIES,
  physical: PHYSICAL_CATEGORIES,
  digital: DIGITAL_CATEGORIES,
} as const;

const SELECT_CLS =
  "flex h-9 w-full rounded-md border border-input bg-background px-2.5 py-1 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

function openRoute(route: string, onNavigate?: (route: string) => void) {
  if (onNavigate) {
    onNavigate(route);
    return;
  }
  window.location.assign(route);
}

/**
 * Editable confirmation card + execution receipt for Copilot Phase-1 actions.
 *
 * No mutation ever runs without the user confirming here. Every field spoken
 * or inferred can be edited inline before execution so speech-to-text typos
 * never reach the vault.
 */
export function CopilotActionCard({
  plan,
  onNavigate,
  onExecuted,
  onSelectChip,
}: CopilotActionCardProps) {
  const uid = useId();
  const [executing, setExecuting] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ExecutionReceipt | null>(null);

  const [willInput, setWillInput] = useState(plan.willDraft?.input ?? "");
  const [willJurisdiction, setWillJurisdiction] = useState(plan.willDraft?.jurisdiction ?? "");
  const [willInstructions, setWillInstructions] = useState(plan.willDraft?.instructions ?? "");

  const [benName, setBenName] = useState(plan.beneficiary?.name ?? "");
  const [benRelationship, setBenRelationship] = useState(plan.beneficiary?.relationship || "Other");
  const [benEmail, setBenEmail] = useState(plan.beneficiary?.email ?? "");
  const [benPhone, setBenPhone] = useState(plan.beneficiary?.phone ?? "");
  const [benNotes, setBenNotes] = useState(plan.beneficiary?.notes ?? "");

  const [assetType, setAssetType] = useState<"financial" | "physical" | "digital">(
    plan.asset?.assetType ?? "financial",
  );
  const [assetName, setAssetName] = useState(plan.asset?.name ?? "");
  const [assetCategory, setAssetCategory] = useState(plan.asset?.category || "OTHER");
  const [assetValue, setAssetValue] = useState(
    plan.asset?.estimatedValue !== null && plan.asset?.estimatedValue !== undefined
      ? String(plan.asset.estimatedValue)
      : "",
  );
  const [assetCurrency, setAssetCurrency] = useState(plan.asset?.currency || "INR");
  const [assetExtra, setAssetExtra] = useState(
    plan.asset?.institution || plan.asset?.location || plan.asset?.platform || "",
  );
  const [assetNotes, setAssetNotes] = useState(plan.asset?.notes ?? "");

  const chips = plan.quickChips ?? [];
  const missing = plan.missingFields ?? [];

  const handleAssetTypeChange = (nextType: "financial" | "physical" | "digital") => {
    setAssetType(nextType);
    const validValues = CATEGORY_OPTIONS[nextType].map((c) => c.value as string);
    if (!validValues.includes(assetCategory)) {
      setAssetCategory("OTHER");
    }
  };

  const executeWillDraft = async () => {
    setErrorMsg(null);
    setExecuting(true);
    try {
      const { data } = await apiClient.post<WillDraftDetail>("/ai/will-generator/drafts", {
        input: willInput.trim(),
        instructions: willInstructions.trim(),
        jurisdiction: willJurisdiction.trim(),
      });
      setReceipt({
        kind: "generate_will_draft",
        draftId: data.id,
        title: data.currentVersion?.content.title ?? "AI Will Draft",
        versionNumber: data.currentVersion?.versionNumber ?? 1,
      });
      toast.success("AI will draft generated and saved.");
      onExecuted?.("generate_will_draft");
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : "Could not generate the will draft.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setExecuting(false);
    }
  };

  const executeCreateBeneficiary = async () => {
    setErrorMsg(null);
    const parsed = createBeneficiarySchema.safeParse({
      name: benName,
      relationship: benRelationship,
      email: benEmail,
      phone: benPhone,
      notes: benNotes,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Check the beneficiary fields.");
      return;
    }

    setExecuting(true);
    try {
      const { data } = await apiClient.post<
        BeneficiaryWithRoles & { invitationEmailSent: boolean }
      >("/beneficiaries", {
        name: parsed.data.name,
        relationship: parsed.data.relationship,
        email: parsed.data.email,
        phone: parsed.data.phone?.trim() || null,
        notes: parsed.data.notes?.trim() || null,
      });
      setReceipt({
        kind: "create_beneficiary",
        id: data.id,
        name: data.name,
        invitationEmailSent: Boolean(data.invitationEmailSent),
      });
      toast.success(`Added beneficiary ${data.name}.`);
      onExecuted?.("create_beneficiary");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not add this beneficiary.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setExecuting(false);
    }
  };

  const executeCreateAsset = async () => {
    setErrorMsg(null);
    const trimmedName = assetName.trim();
    if (!trimmedName) {
      setErrorMsg("Enter a name for this asset.");
      return;
    }
    const numericValue = assetValue.trim() ? Number(assetValue.replace(/[,\s]/g, "")) : null;
    if (numericValue !== null && (!Number.isFinite(numericValue) || numericValue < 0)) {
      setErrorMsg("Enter a valid non-negative estimated value.");
      return;
    }

    const payload: Record<string, unknown> = {
      name: trimmedName,
      category: assetCategory || "OTHER",
      estimatedValue: numericValue,
      currency: assetCurrency || "INR",
      notes: assetNotes.trim() || null,
    };
    if (assetType === "financial") payload.institution = assetExtra.trim() || null;
    if (assetType === "physical") payload.location = assetExtra.trim() || null;
    if (assetType === "digital") payload.platform = assetExtra.trim() || null;

    setExecuting(true);
    try {
      const { data } = await apiClient.post<Asset>(`/assets/${assetType}`, payload);
      setReceipt({
        kind: "create_asset",
        assetType,
        id: data.id,
        name: data.name,
      });
      toast.success(`Added asset ${data.name}.`);
      onExecuted?.("create_asset");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not add this asset.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setExecuting(false);
    }
  };

  const executeDmsCheckIn = async () => {
    setErrorMsg(null);
    setExecuting(true);
    try {
      const { data } = await apiClient.post<{ nextCheckInAt?: string | null } | null>(
        "/dead-man-switch/check-in",
        { confirmed: true },
      );
      setReceipt({
        kind: "dms_check_in",
        nextCheckInAt: data?.nextCheckInAt ?? null,
      });
      toast.success("Dead Man's Switch check-in recorded.");
      onExecuted?.("dms_check_in");
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : "Could not record Dead Man's Switch check-in.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setExecuting(false);
    }
  };

  const downloadWillPdf = async (draftId: string) => {
    setExportingPdf(true);
    try {
      const { data } = await apiClient.download(`/ai/will-generator/drafts/${draftId}/export`);
      downloadFile(
        data.blob,
        data.filename ?? `legacyvault-ai-will-draft-${draftId.slice(0, 8)}.pdf`,
      );
      toast.success("Downloaded draft PDF.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not export draft PDF.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="mt-3 space-y-2.5">
      {chips.length > 0 && !receipt && onSelectChip && (
        <div className="flex flex-wrap gap-1.5" aria-label="Suggested quick replies">
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={executing}
              onClick={() => onSelectChip(chip)}
              className="rounded-full border border-brand-purple/30 bg-brand-purple/10 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors outline-none hover:border-brand-purple/60 hover:bg-brand-purple/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {plan.kind === "navigate" && plan.navigateRoute && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/8 px-3 py-2.5">
          <div className="text-xs">
            <p className="font-medium text-foreground">{plan.navigateLabel || "Open page"}</p>
            <p className="text-muted-foreground">{plan.navigateRoute}</p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => openRoute(plan.navigateRoute!, onNavigate)}
          >
            {plan.navigateLabel || "Open"} <ArrowRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      )}

      {plan.kind === "answer" && plan.navigateRoute && (
        <div>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => openRoute(plan.navigateRoute!, onNavigate)}
          >
            {plan.navigateLabel || "Open page"} <ExternalLink className="size-3" aria-hidden />
          </Button>
        </div>
      )}

      {receipt && (
        <div className="space-y-2 rounded-xl border border-success/35 bg-success/10 p-3 text-xs">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            <div className="min-w-0 flex-1 space-y-1">
              {receipt.kind === "generate_will_draft" && (
                <>
                  <p className="font-medium text-foreground">
                    {receipt.title} (v{receipt.versionNumber}) created
                  </p>
                  <p className="text-muted-foreground">
                    Encrypted in your vault. Review, edit, confirm, or export it in AI Will Studio.
                  </p>
                </>
              )}
              {receipt.kind === "create_beneficiary" && (
                <>
                  <p className="font-medium text-foreground">Beneficiary added: {receipt.name}</p>
                  <p className="text-muted-foreground">
                    {receipt.invitationEmailSent
                      ? "Saved to your vault and invitation email sent."
                      : "Saved to your vault."}
                  </p>
                </>
              )}
              {receipt.kind === "create_asset" && (
                <>
                  <p className="font-medium text-foreground">
                    Added {receipt.assetType} asset: {receipt.name}
                  </p>
                  <p className="text-muted-foreground">
                    Open the asset record if you want to assign beneficiaries or encrypted account
                    numbers.
                  </p>
                </>
              )}
              {receipt.kind === "dms_check_in" && (
                <>
                  <p className="font-medium text-foreground">Check-in recorded</p>
                  <p className="text-muted-foreground">
                    {receipt.nextCheckInAt
                      ? `Next check-in scheduled for ${receipt.nextCheckInAt.slice(0, 10)}.`
                      : "Your Dead Man's Switch timer has been reset."}
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {receipt.kind === "generate_will_draft" && (
              <>
                <Button
                  type="button"
                  size="xs"
                  onClick={() =>
                    openRoute(`/ai/will-generator?draftId=${receipt.draftId}`, onNavigate)
                  }
                >
                  Open in Will Studio <ArrowRight className="size-3" aria-hidden />
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={exportingPdf}
                  onClick={() => void downloadWillPdf(receipt.draftId)}
                >
                  {exportingPdf ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                  ) : (
                    <Download className="size-3" aria-hidden />
                  )}
                  Download Draft PDF
                </Button>
              </>
            )}
            {receipt.kind === "create_beneficiary" && (
              <Button
                type="button"
                size="xs"
                onClick={() => openRoute("/beneficiaries", onNavigate)}
              >
                Open Beneficiaries <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
            {receipt.kind === "create_asset" && (
              <Button
                type="button"
                size="xs"
                onClick={() => openRoute(`/assets/${receipt.assetType}/${receipt.id}`, onNavigate)}
              >
                Open Asset Record <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
            {receipt.kind === "dms_check_in" && (
              <Button
                type="button"
                size="xs"
                onClick={() => openRoute("/dead-man-switch", onNavigate)}
              >
                Open Dead Man&apos;s Switch <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
          </div>
        </div>
      )}

      {!receipt &&
        !dismissed &&
        (plan.kind === "generate_will_draft" ||
          plan.kind === "create_beneficiary" ||
          plan.kind === "create_asset" ||
          plan.kind === "dms_check_in") && (
          <div className="space-y-3 rounded-xl border border-brand-purple/30 bg-background/70 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                {plan.kind === "generate_will_draft" && (
                  <Sparkles className="size-3.5 text-brand-purple" aria-hidden />
                )}
                {plan.kind === "create_beneficiary" && (
                  <UserPlus className="size-3.5 text-primary" aria-hidden />
                )}
                {plan.kind === "create_asset" && (
                  <Wallet className="size-3.5 text-primary" aria-hidden />
                )}
                {plan.kind === "dms_check_in" && (
                  <ShieldCheck className="size-3.5 text-success" aria-hidden />
                )}
                {plan.actionSummary || "Review & confirm action"}
              </span>
              <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                Confirm before saving
              </span>
            </div>

            {missing.length > 0 && (
              <p className="rounded-lg border border-warning/35 bg-warning/10 px-2.5 py-1.5 text-[11px] text-foreground">
                Needs your review: {missing.join(", ")}
              </p>
            )}

            {plan.kind === "generate_will_draft" && (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <Label htmlFor={`will-jurisdiction-${uid}`} className="text-[11px]">
                    Jurisdiction (optional)
                  </Label>
                  <Input
                    id={`will-jurisdiction-${uid}`}
                    value={willJurisdiction}
                    onChange={(e) => setWillJurisdiction(e.target.value)}
                    placeholder="e.g. India (Maharashtra), California, UK"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`will-input-${uid}`} className="text-[11px]">
                    Your wishes & distribution instructions
                  </Label>
                  <Textarea
                    id={`will-input-${uid}`}
                    value={willInput}
                    onChange={(e) => setWillInput(e.target.value)}
                    rows={3}
                    placeholder="Describe who should inherit what, executor, and any special wishes…"
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`will-notes-${uid}`} className="text-[11px]">
                    Additional drafting instructions (optional)
                  </Label>
                  <Input
                    id={`will-notes-${uid}`}
                    value={willInstructions}
                    onChange={(e) => setWillInstructions(e.target.value)}
                    placeholder="e.g. Include digital assets clause and simple plain wording"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}

            {plan.kind === "create_beneficiary" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[11px]">Full name</Label>
                  <Input
                    value={benName}
                    onChange={(e) => setBenName(e.target.value)}
                    placeholder="Full name"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Relationship</Label>
                  <select
                    aria-label="Relationship"
                    value={
                      (RELATIONSHIPS as readonly string[]).includes(benRelationship)
                        ? benRelationship
                        : "Other"
                    }
                    onChange={(e) => setBenRelationship(e.target.value)}
                    className={SELECT_CLS}
                  >
                    {RELATIONSHIPS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Email address</Label>
                  <Input
                    type="email"
                    value={benEmail}
                    onChange={(e) => setBenEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Phone (optional)</Label>
                  <Input
                    value={benPhone}
                    onChange={(e) => setBenPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px]">Notes (optional)</Label>
                  <Input
                    value={benNotes}
                    onChange={(e) => setBenNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}

            {plan.kind === "create_asset" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[11px]">Asset class</Label>
                  <select
                    aria-label="Asset class"
                    value={assetType}
                    onChange={(e) =>
                      handleAssetTypeChange(e.target.value as "financial" | "physical" | "digital")
                    }
                    className={SELECT_CLS}
                  >
                    <option value="financial">Financial</option>
                    <option value="physical">Physical</option>
                    <option value="digital">Digital</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Category</Label>
                  <select
                    aria-label="Asset category"
                    value={assetCategory}
                    onChange={(e) => setAssetCategory(e.target.value)}
                    className={SELECT_CLS}
                  >
                    {CATEGORY_OPTIONS[assetType].map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px]">Asset name</Label>
                  <Input
                    value={assetName}
                    onChange={(e) => setAssetName(e.target.value)}
                    placeholder="e.g. HDFC Savings Account"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Estimated value</Label>
                  <Input
                    value={assetValue}
                    onChange={(e) => setAssetValue(e.target.value)}
                    placeholder="e.g. 500000"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Currency</Label>
                  <select
                    aria-label="Currency"
                    value={assetCurrency}
                    onChange={(e) => setAssetCurrency(e.target.value)}
                    className={SELECT_CLS}
                  >
                    {CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px]">
                    {assetType === "financial"
                      ? "Institution / Bank"
                      : assetType === "physical"
                        ? "Location"
                        : "Platform / Domain"}
                  </Label>
                  <Input
                    value={assetExtra}
                    onChange={(e) => setAssetExtra(e.target.value)}
                    placeholder={
                      assetType === "financial"
                        ? "e.g. HDFC Bank"
                        : assetType === "physical"
                          ? "e.g. Mumbai flat / locker"
                          : "e.g. GitHub, Namecheap"
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px]">Notes (non-secret)</Label>
                  <Input
                    value={assetNotes}
                    onChange={(e) => setAssetNotes(e.target.value)}
                    placeholder="Optional notes (never enter passwords or full account numbers)"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}

            {plan.kind === "dms_check_in" && (
              <p className="text-[11px] leading-4 text-muted-foreground">
                This will record a fresh check-in on your Dead Man&apos;s Switch and reset your
                inactivity countdown.
              </p>
            )}

            {errorMsg && (
              <p role="alert" className="flex items-start gap-1.5 text-[11px] text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                size="xs"
                disabled={executing}
                onClick={() => {
                  if (plan.kind === "generate_will_draft") void executeWillDraft();
                  if (plan.kind === "create_beneficiary") void executeCreateBeneficiary();
                  if (plan.kind === "create_asset") void executeCreateAsset();
                  if (plan.kind === "dms_check_in") void executeDmsCheckIn();
                }}
              >
                {executing && <Loader2 className="size-3 animate-spin" aria-hidden />}
                {plan.kind === "generate_will_draft" && "Confirm & Generate Will Draft"}
                {plan.kind === "create_beneficiary" && "Confirm & Add Beneficiary"}
                {plan.kind === "create_asset" && "Confirm & Save Asset"}
                {plan.kind === "dms_check_in" && "Confirm Check-In Now"}
              </Button>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={executing}
                onClick={() => setDismissed(true)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
    </div>
  );
}
