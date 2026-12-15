"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarHeart,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  Link2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Volume2,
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
import {
  LIFE_EVENT_CATALOGUE,
  LIFE_EVENT_TYPES,
  readLifeEvents,
  type LifeEventType,
  type StoredLifeEvent,
} from "@/lib/legacy-plan/life-events";
import type {
  CopilotCommandKind,
  CopilotCommandResult,
  DocumentAnalysisRecord,
} from "@/lib/types/ai";
import type { Asset, AssetListResult, AssetTypeSlug } from "@/lib/types/asset";
import type { BeneficiaryListResult, BeneficiaryWithRoles } from "@/lib/types/beneficiary";
import type { DocumentSummary } from "@/lib/types/document";
import type { NotificationItem, NotificationListResult } from "@/lib/types/notification";
import type { WillDraftDetail } from "@/lib/types/will-generator";
import {
  DOCUMENT_ANALYSIS_ACTIONS,
  TRANSLATION_LANGUAGES,
  type DocumentAnalysisAction,
} from "@/lib/validators/ai.validators";
import { CURRENCIES } from "@/lib/validators/asset.validators";
import { RELATIONSHIPS, createBeneficiarySchema } from "@/lib/validators/beneficiary.validators";

export interface PendingCardHandlers {
  confirm: () => void;
  cancel: () => void;
}

interface CopilotActionCardProps {
  plan: CopilotCommandResult;
  onNavigate?: (route: string) => void;
  onExecuted?: (kind: CopilotCommandKind) => void;
  onSelectChip?: (chip: string) => void;
  onSpeakText?: (id: string, text: string) => void;
  isLatestPending?: boolean;
  onRegisterPending?: (handlers: PendingCardHandlers | null) => void;
}

type AssetOption = { id: string; assetType: AssetTypeSlug; name: string };

type ExecutionReceipt =
  | { kind: "generate_will_draft"; draftId: string; title: string; versionNumber: number }
  | { kind: "create_beneficiary"; id: string; name: string; invitationEmailSent: boolean }
  | { kind: "create_asset"; assetType: AssetTypeSlug; id: string; name: string }
  | { kind: "dms_check_in"; nextCheckInAt: string | null }
  | {
      kind: "assign_beneficiary";
      assetType: AssetTypeSlug;
      assetId: string;
      assetName: string;
      beneficiaryName: string;
      allocation: number | null;
    }
  | { kind: "create_emergency_contact"; beneficiaryName: string; onTimeout: string }
  | { kind: "record_life_event"; label: string }
  | { kind: "notifications_action"; updated: number }
  | {
      kind: "analyze_document";
      documentName: string;
      action: DocumentAnalysisAction;
      preview: string;
    };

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

function matchByHint<T extends { id: string; name: string }>(
  items: readonly T[],
  hint: string,
): string {
  if (items.length === 0) return "";
  const q = hint.trim().toLowerCase();
  if (!q) return items[0]!.id;
  return items.find((item) => item.name.toLowerCase().includes(q))?.id ?? items[0]!.id;
}

const CONFIRMABLE_KINDS: ReadonlySet<CopilotCommandKind> = new Set([
  "generate_will_draft",
  "create_beneficiary",
  "create_asset",
  "dms_check_in",
  "assign_beneficiary",
  "create_emergency_contact",
  "record_life_event",
  "notifications_action",
  "analyze_document",
]);

/**
 * Editable confirmation card + execution receipt for Copilot voice & command actions.
 *
 * No mutation ever runs without confirmation (button click or explicit hands-free
 * confirmation phrase). Sensitive lookups for existing records stay client-side so
 * personal names and values are never leaked to the LLM planner.
 */
export function CopilotActionCard({
  plan,
  onNavigate,
  onExecuted,
  onSelectChip,
  onSpeakText,
  isLatestPending = false,
  onRegisterPending,
}: CopilotActionCardProps) {
  const uid = useId();
  const [executing, setExecuting] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ExecutionReceipt | null>(null);

  // Will Draft state
  const [willInput, setWillInput] = useState(plan.willDraft?.input ?? "");
  const [willJurisdiction, setWillJurisdiction] = useState(plan.willDraft?.jurisdiction ?? "");
  const [willInstructions, setWillInstructions] = useState(plan.willDraft?.instructions ?? "");

  // Beneficiary state
  const [benName, setBenName] = useState(plan.beneficiary?.name ?? "");
  const [benRelationship, setBenRelationship] = useState(plan.beneficiary?.relationship || "Other");
  const [benEmail, setBenEmail] = useState(plan.beneficiary?.email ?? "");
  const [benPhone, setBenPhone] = useState(plan.beneficiary?.phone ?? "");
  const [benNotes, setBenNotes] = useState(plan.beneficiary?.notes ?? "");

  // Asset state
  const [assetType, setAssetType] = useState<AssetTypeSlug>(plan.asset?.assetType ?? "financial");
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

  const needsBeneficiaries =
    plan.kind === "assign_beneficiary" || plan.kind === "create_emergency_contact";
  const needsAssets = plan.kind === "assign_beneficiary";
  const needsDocs = plan.kind === "analyze_document";
  const needsNotifications = plan.kind === "notifications_action";
  const needsContext = needsBeneficiaries || needsAssets || needsDocs || needsNotifications;

  // Client-loaded options for assign / emergency contact / analyze document / notifications
  const [beneficiaryOptions, setBeneficiaryOptions] = useState<BeneficiaryWithRoles[]>([]);
  const [assetOptions, setAssetOptions] = useState<AssetOption[]>([]);
  const [documentOptions, setDocumentOptions] = useState<DocumentSummary[]>([]);
  const [unreadItems, setUnreadItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loadingContext, setLoadingContext] = useState(needsContext);

  // Assignment state
  const [selectedAssetKey, setSelectedAssetKey] = useState("");
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState("");
  const [allocationPct, setAllocationPct] = useState(
    plan.assignment?.allocationPercentage !== null &&
      plan.assignment?.allocationPercentage !== undefined
      ? String(plan.assignment.allocationPercentage)
      : "100",
  );

  // Emergency contact state
  const [eaBeneficiaryId, setEaBeneficiaryId] = useState("");
  const [eaTimeoutRule, setEaTimeoutRule] = useState<"WAIT" | "AUTO_GRANT" | "DENY">(
    plan.emergencyContact?.onTimeout ?? "WAIT",
  );
  const [eaTimeoutHours, setEaTimeoutHours] = useState(
    String(plan.emergencyContact?.timeoutHours ?? 48),
  );

  // Life event state
  const [lifeEventType, setLifeEventType] = useState<LifeEventType>(
    plan.lifeEvent?.eventType ?? "FINANCIAL_CHANGE",
  );
  const [lifeEventDate, setLifeEventDate] = useState(plan.lifeEvent?.occurredOn ?? "");

  // Document analysis state
  const [selectedDocId, setSelectedDocId] = useState("");
  const [docAction, setDocAction] = useState<DocumentAnalysisAction>(
    plan.documentAnalysis?.action ?? "summary",
  );
  const [docLanguage, setDocLanguage] = useState(plan.documentAnalysis?.language || "Hindi");

  useEffect(() => {
    if (!needsContext) return;
    let cancelled = false;

    const load = async () => {
      try {
        if (needsBeneficiaries) {
          const { data } = await apiClient.get<BeneficiaryListResult>("/beneficiaries", {
            query: { limit: 100 },
          });
          if (!cancelled) {
            const list = data.items.filter((b) => b.status !== "INACTIVE");
            setBeneficiaryOptions(list);
            const benHint =
              plan.kind === "assign_beneficiary"
                ? (plan.assignment?.beneficiaryHint ?? "")
                : (plan.emergencyContact?.beneficiaryHint ?? "");
            const matched = matchByHint(list, benHint);
            setSelectedBeneficiaryId(matched);
            setEaBeneficiaryId(matched);
          }
        }
        if (needsAssets) {
          const slugs: AssetTypeSlug[] = plan.assignment?.assetType
            ? [plan.assignment.assetType]
            : ["financial", "physical", "digital"];
          const results = await Promise.all(
            slugs.map(async (slug) => {
              const { data } = await apiClient.get<AssetListResult>(`/assets/${slug}`, {
                query: { limit: 100 },
              });
              return data.items.map((item) => ({
                id: item.asset.id,
                assetType: slug,
                name: item.asset.name,
              }));
            }),
          );
          if (!cancelled) {
            const flat = results.flat();
            setAssetOptions(flat);
            const matchedId = matchByHint(flat, plan.assignment?.assetHint ?? "");
            const found = flat.find((item) => item.id === matchedId);
            setSelectedAssetKey(found ? `${found.assetType}:${found.id}` : "");
          }
        }
        if (needsDocs) {
          const { data } = await apiClient.get<{ items: DocumentSummary[] }>("/documents", {
            query: { limit: 100 },
          });
          if (!cancelled) {
            setDocumentOptions(data.items);
            setSelectedDocId(matchByHint(data.items, plan.documentAnalysis?.documentHint ?? ""));
          }
        }
        if (needsNotifications) {
          const { data } = await apiClient.get<NotificationListResult>("/notifications", {
            query: { unreadOnly: "true", limit: 10 },
          });
          if (!cancelled) {
            setUnreadItems(data.items);
            setUnreadCount(data.unreadCount);
          }
        }
      } catch {
        // Inline validation handles empty pickers cleanly if a fetch fails.
      } finally {
        if (!cancelled) setLoadingContext(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    needsAssets,
    needsBeneficiaries,
    needsContext,
    needsDocs,
    needsNotifications,
    plan.assignment?.assetHint,
    plan.assignment?.assetType,
    plan.assignment?.beneficiaryHint,
    plan.documentAnalysis?.documentHint,
    plan.emergencyContact?.beneficiaryHint,
    plan.kind,
  ]);

  const chips = plan.quickChips ?? [];
  const missing = plan.missingFields ?? [];

  const handleAssetTypeChange = (nextType: AssetTypeSlug) => {
    setAssetType(nextType);
    const validValues = CATEGORY_OPTIONS[nextType].map((c) => c.value as string);
    if (!validValues.includes(assetCategory)) {
      setAssetCategory("OTHER");
    }
  };

  const runAction = async (fallbackMsg: string, work: () => Promise<void>) => {
    setErrorMsg(null);
    setExecuting(true);
    try {
      await work();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : fallbackMsg;
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setExecuting(false);
    }
  };

  const executeWillDraft = () =>
    runAction("Could not generate the will draft.", async () => {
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
    });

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

    await runAction("Could not add this beneficiary.", async () => {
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
    });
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

    await runAction("Could not add this asset.", async () => {
      const { data } = await apiClient.post<Asset>(`/assets/${assetType}`, payload);
      setReceipt({
        kind: "create_asset",
        assetType,
        id: data.id,
        name: data.name,
      });
      toast.success(`Added asset ${data.name}.`);
      onExecuted?.("create_asset");
    });
  };

  const executeDmsCheckIn = () =>
    runAction("Could not record Dead Man's Switch check-in.", async () => {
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
    });

  const executeAssignBeneficiary = async () => {
    setErrorMsg(null);
    const [slug, assetId] = selectedAssetKey.split(":") as [
      AssetTypeSlug | undefined,
      string | undefined,
    ];
    if (!slug || !assetId) {
      setErrorMsg("Select an asset first.");
      return;
    }
    if (!selectedBeneficiaryId) {
      setErrorMsg("Select a beneficiary first.");
      return;
    }
    const pct = allocationPct.trim() ? Number(allocationPct.trim()) : null;
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) {
      setErrorMsg("Allocation percentage must be between 0 and 100.");
      return;
    }

    await runAction("Could not assign beneficiary to asset.", async () => {
      await apiClient.post(`/assets/${slug}/${assetId}/assign`, {
        beneficiaryId: selectedBeneficiaryId,
        allocationPercentage: pct,
        confirmed: true,
      });
      const assetObj = assetOptions.find((a) => a.id === assetId);
      const benObj = beneficiaryOptions.find((b) => b.id === selectedBeneficiaryId);
      setReceipt({
        kind: "assign_beneficiary",
        assetType: slug,
        assetId,
        assetName: assetObj?.name ?? "Asset",
        beneficiaryName: benObj?.name ?? "Beneficiary",
        allocation: pct,
      });
      toast.success("Beneficiary assigned to asset.");
      onExecuted?.("assign_beneficiary");
    });
  };

  const executeCreateEmergencyContact = async () => {
    setErrorMsg(null);
    if (!eaBeneficiaryId) {
      setErrorMsg("Select an eligible beneficiary first.");
      return;
    }
    const hours =
      eaTimeoutRule === "WAIT" ? null : Math.min(Math.max(Number(eaTimeoutHours) || 48, 1), 168);

    await runAction("Could not configure emergency contact.", async () => {
      await apiClient.post("/emergency-access/contacts", {
        beneficiaryId: eaBeneficiaryId,
        accessScope: { documents: [], assets: [], videos: [], planSections: [] },
        onTimeout: eaTimeoutRule,
        timeoutHours: hours,
        requestExpiryHours: 72,
        accessDurationHours: 72,
      });
      const benObj = beneficiaryOptions.find((b) => b.id === eaBeneficiaryId);
      setReceipt({
        kind: "create_emergency_contact",
        beneficiaryName: benObj?.name ?? "Emergency contact",
        onTimeout: eaTimeoutRule,
      });
      toast.success("Emergency contact configured.");
      onExecuted?.("create_emergency_contact");
    });
  };

  const executeRecordLifeEvent = async () => {
    setErrorMsg(null);
    if (lifeEventDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(lifeEventDate.trim())) {
      setErrorMsg("Use YYYY-MM-DD date format or leave blank.");
      return;
    }

    await runAction("Could not record life event.", async () => {
      const { data: profile } = await apiClient.get<{ preferences?: Record<string, unknown> }>(
        "/users/me",
      );
      const existingPrefs = profile.preferences ?? {};
      const existingEvents = readLifeEvents(existingPrefs);
      const newEvent: StoredLifeEvent = {
        id: `evt-${crypto.randomUUID().slice(0, 12)}`,
        type: lifeEventType,
        occurredOn: lifeEventDate.trim() || null,
        recordedAt: new Date().toISOString(),
        done: [],
      };
      await apiClient.patch("/users/me/preferences", {
        preferences: { ...existingPrefs, lifeEvents: [newEvent, ...existingEvents].slice(0, 50) },
      });
      const label = LIFE_EVENT_CATALOGUE[lifeEventType].label;
      setReceipt({ kind: "record_life_event", label });
      toast.success(`${label} recorded.`);
      onExecuted?.("record_life_event");
    });
  };

  const executeMarkNotificationsRead = () =>
    runAction("Could not mark notifications read.", async () => {
      const { data } = await apiClient.post<{ updated: number; unreadCount: number }>(
        "/notifications/read",
        { ids: [] },
      );
      setUnreadItems([]);
      setUnreadCount(data.unreadCount);
      setReceipt({ kind: "notifications_action", updated: data.updated });
      toast.success("Notifications marked as read.");
      onExecuted?.("notifications_action");
    });

  const executeAnalyzeDocument = async () => {
    setErrorMsg(null);
    if (!selectedDocId) {
      setErrorMsg("Select a document first.");
      return;
    }
    await runAction("Could not analyze document.", async () => {
      const { data } = await apiClient.post<DocumentAnalysisRecord>(
        `/ai/documents/${selectedDocId}/analyses`,
        {
          action: docAction,
          ...(docAction === "translate" ? { language: docLanguage || "Hindi" } : {}),
        },
      );
      const docObj = documentOptions.find((d) => d.id === selectedDocId);
      const preview =
        data.action === "summary"
          ? data.data.executiveSummary
          : data.action === "extract"
            ? `${data.data.documentType}: ${data.data.fields.length} key fields extracted`
            : data.data.text.slice(0, 320);
      setReceipt({
        kind: "analyze_document",
        documentName: docObj?.name ?? "Document",
        action: docAction,
        preview,
      });
      toast.success(`Document ${docAction} ready.`);
      onExecuted?.("analyze_document");
    });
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

  const confirmAction = () => {
    if (executing || receipt || dismissed) return;
    switch (plan.kind) {
      case "generate_will_draft":
        void executeWillDraft();
        break;
      case "create_beneficiary":
        void executeCreateBeneficiary();
        break;
      case "create_asset":
        void executeCreateAsset();
        break;
      case "dms_check_in":
        void executeDmsCheckIn();
        break;
      case "assign_beneficiary":
        void executeAssignBeneficiary();
        break;
      case "create_emergency_contact":
        void executeCreateEmergencyContact();
        break;
      case "record_life_event":
        void executeRecordLifeEvent();
        break;
      case "notifications_action":
        void executeMarkNotificationsRead();
        break;
      case "analyze_document":
        void executeAnalyzeDocument();
        break;
      default:
        break;
    }
  };

  const confirmRef = useRef(confirmAction);
  useEffect(() => {
    confirmRef.current = confirmAction;
  });

  useEffect(() => {
    if (!onRegisterPending) return;
    const isPending = isLatestPending && !receipt && !dismissed && CONFIRMABLE_KINDS.has(plan.kind);
    if (!isPending) {
      onRegisterPending(null);
      return;
    }
    onRegisterPending({
      confirm: () => confirmRef.current(),
      cancel: () => setDismissed(true),
    });
    return () => onRegisterPending(null);
  }, [dismissed, isLatestPending, onRegisterPending, plan.kind, receipt]);

  const showConfirmForm = !receipt && !dismissed && CONFIRMABLE_KINDS.has(plan.kind);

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
              {receipt.kind === "assign_beneficiary" && (
                <>
                  <p className="font-medium text-foreground">
                    Assigned {receipt.beneficiaryName} to {receipt.assetName}
                  </p>
                  <p className="text-muted-foreground">
                    {receipt.allocation !== null
                      ? `Share recorded: ${receipt.allocation}%.`
                      : "Assignment recorded."}
                  </p>
                </>
              )}
              {receipt.kind === "create_emergency_contact" && (
                <>
                  <p className="font-medium text-foreground">
                    Emergency contact configured: {receipt.beneficiaryName}
                  </p>
                  <p className="text-muted-foreground">Timeout policy: {receipt.onTimeout}.</p>
                </>
              )}
              {receipt.kind === "record_life_event" && (
                <>
                  <p className="font-medium text-foreground">
                    Life event recorded: {receipt.label}
                  </p>
                  <p className="text-muted-foreground">
                    Checklist steps are now active in Life Events and your Action Centre.
                  </p>
                </>
              )}
              {receipt.kind === "notifications_action" && (
                <>
                  <p className="font-medium text-foreground">Notifications marked as read</p>
                  <p className="text-muted-foreground">
                    Updated {receipt.updated} unread notification{receipt.updated === 1 ? "" : "s"}.
                  </p>
                </>
              )}
              {receipt.kind === "analyze_document" && (
                <>
                  <p className="font-medium text-foreground">
                    {receipt.documentName} ({receipt.action}) ready
                  </p>
                  <p className="text-muted-foreground">{receipt.preview}</p>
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
            {(receipt.kind === "create_asset" || receipt.kind === "assign_beneficiary") && (
              <Button
                type="button"
                size="xs"
                onClick={() =>
                  openRoute(
                    `/assets/${receipt.assetType}/${receipt.kind === "create_asset" ? receipt.id : receipt.assetId}`,
                    onNavigate,
                  )
                }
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
            {receipt.kind === "create_emergency_contact" && (
              <Button
                type="button"
                size="xs"
                onClick={() => openRoute("/emergency-access", onNavigate)}
              >
                Open Emergency Access <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
            {receipt.kind === "record_life_event" && (
              <Button type="button" size="xs" onClick={() => openRoute("/life-events", onNavigate)}>
                Open Life Events <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
            {receipt.kind === "notifications_action" && (
              <Button
                type="button"
                size="xs"
                onClick={() => openRoute("/notifications", onNavigate)}
              >
                Open Notifications <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
            {receipt.kind === "analyze_document" && (
              <>
                <Button type="button" size="xs" onClick={() => openRoute("/documents", onNavigate)}>
                  Open Document Vault <ArrowRight className="size-3" aria-hidden />
                </Button>
                {onSpeakText && receipt.preview && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onSpeakText(`doc-${uid}`, receipt.preview)}
                  >
                    <Volume2 className="size-3" aria-hidden /> Read result
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {showConfirmForm && (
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
              {plan.kind === "assign_beneficiary" && (
                <Link2 className="size-3.5 text-primary" aria-hidden />
              )}
              {plan.kind === "create_emergency_contact" && (
                <ShieldAlert className="size-3.5 text-primary" aria-hidden />
              )}
              {plan.kind === "record_life_event" && (
                <CalendarHeart className="size-3.5 text-brand-purple" aria-hidden />
              )}
              {plan.kind === "notifications_action" && (
                <Bell className="size-3.5 text-primary" aria-hidden />
              )}
              {plan.kind === "analyze_document" && (
                <FileSearch className="size-3.5 text-brand-purple" aria-hidden />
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
                  onChange={(e) => handleAssetTypeChange(e.target.value as AssetTypeSlug)}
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

          {plan.kind === "assign_beneficiary" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px]">Asset</Label>
                <select
                  aria-label="Asset"
                  disabled={loadingContext}
                  value={selectedAssetKey}
                  onChange={(e) => setSelectedAssetKey(e.target.value)}
                  className={SELECT_CLS}
                >
                  {assetOptions.length === 0 ? (
                    <option value="">
                      {loadingContext ? "Loading assets…" : "No assets found"}
                    </option>
                  ) : (
                    assetOptions.map((item) => (
                      <option
                        key={`${item.assetType}:${item.id}`}
                        value={`${item.assetType}:${item.id}`}
                      >
                        {item.name} ({item.assetType})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Beneficiary</Label>
                <select
                  aria-label="Beneficiary"
                  disabled={loadingContext}
                  value={selectedBeneficiaryId}
                  onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {beneficiaryOptions.length === 0 ? (
                    <option value="">
                      {loadingContext ? "Loading beneficiaries…" : "No eligible beneficiaries"}
                    </option>
                  ) : (
                    beneficiaryOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.relationship})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Share (%)</Label>
                <Input
                  value={allocationPct}
                  onChange={(e) => setAllocationPct(e.target.value)}
                  placeholder="e.g. 50 or 100"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}

          {plan.kind === "create_emergency_contact" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px]">Beneficiary</Label>
                <select
                  aria-label="Emergency contact beneficiary"
                  disabled={loadingContext}
                  value={eaBeneficiaryId}
                  onChange={(e) => setEaBeneficiaryId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {beneficiaryOptions.length === 0 ? (
                    <option value="">
                      {loadingContext ? "Loading beneficiaries…" : "No eligible beneficiaries"}
                    </option>
                  ) : (
                    beneficiaryOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.relationship})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">If unanswered after timeout</Label>
                <select
                  aria-label="Timeout policy"
                  value={eaTimeoutRule}
                  onChange={(e) =>
                    setEaTimeoutRule(e.target.value as "WAIT" | "AUTO_GRANT" | "DENY")
                  }
                  className={SELECT_CLS}
                >
                  <option value="WAIT">Wait for my decision</option>
                  <option value="AUTO_GRANT">Auto-grant after timeout</option>
                  <option value="DENY">Auto-deny after timeout</option>
                </select>
              </div>
              {eaTimeoutRule !== "WAIT" && (
                <div className="space-y-1">
                  <Label className="text-[11px]">Timeout hours (1–168)</Label>
                  <Input
                    value={eaTimeoutHours}
                    onChange={(e) => setEaTimeoutHours(e.target.value)}
                    placeholder="48"
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {plan.kind === "record_life_event" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Life event</Label>
                <select
                  aria-label="Life event type"
                  value={lifeEventType}
                  onChange={(e) => setLifeEventType(e.target.value as LifeEventType)}
                  className={SELECT_CLS}
                >
                  {LIFE_EVENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {LIFE_EVENT_CATALOGUE[type].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Date (optional, YYYY-MM-DD)</Label>
                <Input
                  value={lifeEventDate}
                  onChange={(e) => setLifeEventDate(e.target.value)}
                  placeholder="2026-12-15"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}

          {plan.kind === "notifications_action" && (
            <div className="space-y-2">
              {loadingContext ? (
                <p className="text-muted-foreground">Loading unread notifications…</p>
              ) : unreadCount === 0 ? (
                <p className="text-muted-foreground">You have no unread notifications.</p>
              ) : (
                <>
                  <p className="font-medium text-foreground">
                    {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}:
                  </p>
                  <ul className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-border/70 bg-surface/60 p-2">
                    {unreadItems.map((item) => (
                      <li key={item.id} className="truncate text-[11px]">
                        <span className="font-medium">{item.title}:</span> {item.content}
                      </li>
                    ))}
                  </ul>
                  {onSpeakText && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        onSpeakText(
                          `notif-${uid}`,
                          unreadItems.map((n) => `${n.title}. ${n.content}`).join(" "),
                        )
                      }
                    >
                      <Volume2 className="size-3" aria-hidden /> Read notifications aloud
                    </Button>
                  )}
                </>
              )}
            </div>
          )}

          {plan.kind === "analyze_document" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px]">Vault document</Label>
                <select
                  aria-label="Vault document"
                  disabled={loadingContext}
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {documentOptions.length === 0 ? (
                    <option value="">
                      {loadingContext ? "Loading documents…" : "No documents in vault"}
                    </option>
                  ) : (
                    documentOptions.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Analysis</Label>
                <select
                  aria-label="Document analysis action"
                  value={docAction}
                  onChange={(e) => setDocAction(e.target.value as DocumentAnalysisAction)}
                  className={SELECT_CLS}
                >
                  {DOCUMENT_ANALYSIS_ACTIONS.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </select>
              </div>
              {docAction === "translate" && (
                <div className="space-y-1">
                  <Label className="text-[11px]">Target language</Label>
                  <select
                    aria-label="Target language"
                    value={docLanguage}
                    onChange={(e) => setDocLanguage(e.target.value)}
                    className={SELECT_CLS}
                  >
                    {TRANSLATION_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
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
              disabled={executing || loadingContext}
              onClick={confirmAction}
            >
              {executing && <Loader2 className="size-3 animate-spin" aria-hidden />}
              {plan.kind === "generate_will_draft" && "Confirm & Generate Will Draft"}
              {plan.kind === "create_beneficiary" && "Confirm & Add Beneficiary"}
              {plan.kind === "create_asset" && "Confirm & Save Asset"}
              {plan.kind === "dms_check_in" && "Confirm Check-In Now"}
              {plan.kind === "assign_beneficiary" && "Confirm Assignment"}
              {plan.kind === "create_emergency_contact" && "Confirm Emergency Contact"}
              {plan.kind === "record_life_event" && "Confirm & Record Event"}
              {plan.kind === "notifications_action" && "Mark All Read"}
              {plan.kind === "analyze_document" && "Confirm & Run Document AI"}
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
