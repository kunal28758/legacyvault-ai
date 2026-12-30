"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarHeart,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileDiff,
  FileQuestion,
  FileSearch,
  Link2,
  Loader2,
  Mail,
  Scale,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Video,
  Volume2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import { streamAI } from "@/hooks/use-ai";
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
import type { AdvisorRole, CreateAdvisorReviewResult } from "@/lib/types/advisor";
import type {
  CopilotCommandKind,
  CopilotCommandResult,
  DocumentAnalysisRecord,
  DocumentComparisonResult,
} from "@/lib/types/ai";
import type { Asset, AssetListResult, AssetTypeSlug } from "@/lib/types/asset";
import type { BeneficiaryListResult, BeneficiaryWithRoles } from "@/lib/types/beneficiary";
import type { DocumentSummary } from "@/lib/types/document";
import type { EmergencyRequest } from "@/lib/types/emergency-access";
import type { LegacyPlan, LegacyPlanOverview } from "@/lib/types/legacy-plan";
import type { NotificationItem, NotificationListResult } from "@/lib/types/notification";
import type { VideoListResult, VideoMessage } from "@/lib/types/video";
import type { WillDraftDetail, WillDraftSummary } from "@/lib/types/will-generator";
import { ADVISOR_ROLES, createAdvisorReviewBodySchema } from "@/lib/validators/advisor.validators";
import {
  DOCUMENT_ANALYSIS_ACTIONS,
  SENSITIVE_COPILOT_KINDS,
  TRANSLATION_LANGUAGES,
  type DocumentAnalysisAction,
} from "@/lib/validators/ai.validators";
import { CURRENCIES } from "@/lib/validators/asset.validators";
import { RELATIONSHIPS, createBeneficiarySchema } from "@/lib/validators/beneficiary.validators";

export interface PendingCardHandlers {
  confirm: () => void;
  cancel: () => void;
  allowVoiceConfirm: boolean;
  kind: CopilotCommandKind;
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

type WillActionMode = "confirm" | "regenerate" | "export_pdf" | "finalize_plan" | "export_plan_pdf";
type DmsControlMode = "pause" | "resume" | "cancel_escalation";

type ExecutionReceipt =
  | { kind: "generate_will_draft"; draftId: string; title: string; versionNumber: number }
  | {
      kind: "will_action";
      mode: WillActionMode;
      label: string;
      draftId?: string;
      planId?: string;
    }
  | { kind: "create_beneficiary"; id: string; name: string; invitationEmailSent: boolean }
  | { kind: "invite_beneficiary"; name: string; emailSent: boolean }
  | { kind: "create_asset"; assetType: AssetTypeSlug; id: string; name: string }
  | { kind: "dms_check_in"; nextCheckInAt: string | null }
  | { kind: "dms_control"; action: DmsControlMode }
  | {
      kind: "assign_beneficiary";
      assetType: AssetTypeSlug;
      assetId: string;
      assetName: string;
      beneficiaryName: string;
      allocation: number | null;
    }
  | { kind: "create_emergency_contact"; beneficiaryName: string; onTimeout: string }
  | { kind: "emergency_decision"; decision: "APPROVE" | "DENY"; requesterEmail: string }
  | { kind: "record_life_event"; label: string }
  | { kind: "notifications_action"; updated: number }
  | {
      kind: "analyze_document";
      documentName: string;
      action: DocumentAnalysisAction;
      preview: string;
    }
  | {
      kind: "compare_documents";
      title: string;
      summary: string;
      conflictCount: number;
      diffCount: number;
    }
  | { kind: "ask_document"; documentName: string; answer: string }
  | { kind: "share_document"; documentName: string; beneficiaryName: string; emailSent: boolean }
  | { kind: "advisor_review"; advisorName: string; role: AdvisorRole; shareUrl: string }
  | { kind: "export_account"; format: "xlsx" | "csv"; filename: string }
  | { kind: "assign_video"; videoTitle: string; beneficiaryName: string };

const CATEGORY_OPTIONS = {
  financial: FINANCIAL_CATEGORIES,
  physical: PHYSICAL_CATEGORIES,
  digital: DIGITAL_CATEGORIES,
} as const;

const SELECT_CLS =
  "flex h-10 w-full rounded-md border border-input bg-background px-2.5 py-1 text-base shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-sm";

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
  "will_action",
  "create_beneficiary",
  "invite_beneficiary",
  "create_asset",
  "dms_check_in",
  "dms_control",
  "assign_beneficiary",
  "create_emergency_contact",
  "emergency_decision",
  "record_life_event",
  "notifications_action",
  "analyze_document",
  "compare_documents",
  "ask_document",
  "share_document",
  "advisor_review",
  "export_account",
  "assign_video",
]);

const CONFIRM_BUTTON_LABELS: Partial<Record<CopilotCommandKind, string>> = {
  generate_will_draft: "Confirm & Generate Will Draft",
  will_action: "Confirm & Run Will Action",
  create_beneficiary: "Confirm & Add Beneficiary",
  invite_beneficiary: "Confirm & Send Invite",
  create_asset: "Confirm & Save Asset",
  dms_check_in: "Confirm Check-In Now",
  dms_control: "Confirm Switch Update",
  assign_beneficiary: "Confirm Assignment",
  create_emergency_contact: "Confirm Emergency Contact",
  emergency_decision: "Confirm Decision",
  record_life_event: "Confirm & Record Event",
  notifications_action: "Mark All Read",
  analyze_document: "Confirm & Run Document AI",
  compare_documents: "Confirm & Compare Documents",
  ask_document: "Ask Document",
  share_document: "Confirm & Share Document",
  advisor_review: "Create Advisor Review Link",
  export_account: "Confirm & Download Export",
  assign_video: "Confirm Video Assignment",
};

const RECEIPT_LINKS: Partial<Record<ExecutionReceipt["kind"], { route: string; label: string }>> = {
  create_beneficiary: { route: "/beneficiaries", label: "Open Beneficiaries" },
  invite_beneficiary: { route: "/beneficiaries", label: "Open Beneficiaries" },
  dms_check_in: { route: "/dead-man-switch", label: "Open Dead Man's Switch" },
  dms_control: { route: "/dead-man-switch", label: "Open Dead Man's Switch" },
  create_emergency_contact: { route: "/emergency-access", label: "Open Emergency Access" },
  emergency_decision: { route: "/emergency-access", label: "Open Emergency Access" },
  record_life_event: { route: "/life-events", label: "Open Life Events" },
  notifications_action: { route: "/notifications", label: "Open Notifications" },
  analyze_document: { route: "/documents", label: "Open Document Vault" },
  compare_documents: { route: "/documents", label: "Open Document Vault" },
  ask_document: { route: "/documents", label: "Open Document Vault" },
  share_document: { route: "/documents", label: "Open Document Vault" },
  advisor_review: { route: "/legacy-plan", label: "Open Legacy Plan" },
  export_account: { route: "/settings", label: "Open Settings" },
  assign_video: { route: "/video-legacy", label: "Open Video Legacy" },
};

function renderHeaderIcon(kind: CopilotCommandKind): ReactNode {
  switch (kind) {
    case "generate_will_draft":
    case "will_action":
      return <Sparkles className="size-3.5 text-brand-purple" aria-hidden />;
    case "create_beneficiary":
      return <UserPlus className="size-3.5 text-primary" aria-hidden />;
    case "invite_beneficiary":
      return <Mail className="size-3.5 text-primary" aria-hidden />;
    case "create_asset":
      return <Wallet className="size-3.5 text-primary" aria-hidden />;
    case "dms_check_in":
    case "dms_control":
      return <ShieldCheck className="size-3.5 text-success" aria-hidden />;
    case "assign_beneficiary":
      return <Link2 className="size-3.5 text-primary" aria-hidden />;
    case "create_emergency_contact":
    case "emergency_decision":
      return <ShieldAlert className="size-3.5 text-primary" aria-hidden />;
    case "record_life_event":
      return <CalendarHeart className="size-3.5 text-brand-purple" aria-hidden />;
    case "notifications_action":
      return <Bell className="size-3.5 text-primary" aria-hidden />;
    case "analyze_document":
      return <FileSearch className="size-3.5 text-brand-purple" aria-hidden />;
    case "compare_documents":
      return <FileDiff className="size-3.5 text-brand-purple" aria-hidden />;
    case "ask_document":
      return <FileQuestion className="size-3.5 text-brand-purple" aria-hidden />;
    case "share_document":
      return <Share2 className="size-3.5 text-primary" aria-hidden />;
    case "advisor_review":
      return <Scale className="size-3.5 text-brand-purple" aria-hidden />;
    case "export_account":
      return <Download className="size-3.5 text-primary" aria-hidden />;
    case "assign_video":
      return <Video className="size-3.5 text-primary" aria-hidden />;
    default:
      return null;
  }
}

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
  const [mfaSetupRequired, setMfaSetupRequired] = useState(false);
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

  const reverified = useReverifiedAction();

  const needsBeneficiaries =
    plan.kind === "assign_beneficiary" ||
    plan.kind === "create_emergency_contact" ||
    plan.kind === "invite_beneficiary" ||
    plan.kind === "share_document" ||
    plan.kind === "assign_video";
  const needsAssets = plan.kind === "assign_beneficiary";
  const needsDocs =
    plan.kind === "analyze_document" ||
    plan.kind === "compare_documents" ||
    plan.kind === "ask_document" ||
    plan.kind === "share_document";
  const needsNotifications = plan.kind === "notifications_action";
  const needsWills = plan.kind === "will_action";
  const needsEaRequests = plan.kind === "emergency_decision";
  const needsVideos = plan.kind === "assign_video";
  const needsContext =
    needsBeneficiaries ||
    needsAssets ||
    needsDocs ||
    needsNotifications ||
    needsWills ||
    needsEaRequests ||
    needsVideos;

  // Client-loaded options for pickers
  const [beneficiaryOptions, setBeneficiaryOptions] = useState<BeneficiaryWithRoles[]>([]);
  const [assetOptions, setAssetOptions] = useState<AssetOption[]>([]);
  const [documentOptions, setDocumentOptions] = useState<DocumentSummary[]>([]);
  const [unreadItems, setUnreadItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [willDraftOptions, setWillDraftOptions] = useState<WillDraftSummary[]>([]);
  const [legacyPlanTarget, setLegacyPlanTarget] = useState<LegacyPlan | null>(null);
  const [eaRequestOptions, setEaRequestOptions] = useState<EmergencyRequest[]>([]);
  const [videoOptions, setVideoOptions] = useState<VideoMessage[]>([]);
  const [loadingContext, setLoadingContext] = useState(needsContext);
  const [confirmationSpent, setConfirmationSpent] = useState(false);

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
  const [eaPlanSections, setEaPlanSections] = useState<string[]>([]);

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

  // Phase 3 states: will action, document compare/ask/share, advisor, invite, DMS, EA, export, video
  const [willActionMode, setWillActionMode] = useState<WillActionMode>(
    plan.willAction?.action ?? "confirm",
  );
  const [selectedDraftId, setSelectedDraftId] = useState("");
  const [willActionNotes, setWillActionNotes] = useState(plan.willAction?.instructions ?? "");
  const [willActionJurisdiction, setWillActionJurisdiction] = useState(
    plan.willAction?.jurisdiction ?? "",
  );
  const [ackIncompletePlan, setAckIncompletePlan] = useState(
    Boolean(plan.willAction?.acknowledgeIncomplete),
  );
  const [compareDocAId, setCompareDocAId] = useState("");
  const [compareDocBId, setCompareDocBId] = useState("");
  const [askQuestion, setAskQuestion] = useState(plan.askDocument?.question ?? "");
  const [advisorName, setAdvisorName] = useState(plan.advisorReview?.advisorName ?? "");
  const [advisorEmail, setAdvisorEmail] = useState(plan.advisorReview?.advisorEmail ?? "");
  const [advisorRole, setAdvisorRole] = useState<AdvisorRole>(
    plan.advisorReview?.advisorRole ?? "LEGAL_ADVISOR",
  );
  const [advisorDays, setAdvisorDays] = useState(String(plan.advisorReview?.expiresInDays ?? 14));
  const [dmsControlMode, setDmsControlMode] = useState<DmsControlMode>(
    plan.dmsControl?.action ?? "pause",
  );
  const [selectedEaRequestId, setSelectedEaRequestId] = useState("");
  const [eaDecision, setEaDecision] = useState<"APPROVE" | "DENY">(
    plan.emergencyDecision?.decision ?? "APPROVE",
  );
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">(
    plan.exportAccount?.format ?? "xlsx",
  );
  const [selectedVideoId, setSelectedVideoId] = useState("");
  const [streamPreview, setStreamPreview] = useState("");

  useEffect(() => {
    if (!needsContext) return;
    const ac = new AbortController();

    const load = async () => {
      try {
        await Promise.all([
          needsBeneficiaries
            ? apiClient
                .get<BeneficiaryListResult>("/beneficiaries", {
                  query: { limit: 100 },
                  signal: ac.signal,
                })
                .then(({ data }) => {
                  if (ac.signal.aborted) return;
                  const list = data.items.filter((b) => b.status !== "INACTIVE");
                  setBeneficiaryOptions(list);
                  const benHint =
                    plan.assignment?.beneficiaryHint ??
                    plan.emergencyContact?.beneficiaryHint ??
                    plan.inviteBeneficiary?.beneficiaryHint ??
                    plan.shareDocument?.beneficiaryHint ??
                    plan.assignVideo?.beneficiaryHint ??
                    "";
                  const matched = matchByHint(list, benHint);
                  setSelectedBeneficiaryId(matched);
                  setEaBeneficiaryId(matched);
                })
            : Promise.resolve(),
          needsAssets
            ? Promise.all(
                (
                  (plan.assignment?.assetType
                    ? [plan.assignment.assetType]
                    : ["financial", "physical", "digital"]) as AssetTypeSlug[]
                ).map(async (slug) => {
                  const { data } = await apiClient.get<AssetListResult>(`/assets/${slug}`, {
                    query: { limit: 100 },
                    signal: ac.signal,
                  });
                  return data.items.map((item) => ({
                    id: item.asset.id,
                    assetType: slug,
                    name: item.asset.name,
                  }));
                }),
              ).then((results) => {
                if (ac.signal.aborted) return;
                const flat = results.flat();
                setAssetOptions(flat);
                const matchedId = matchByHint(flat, plan.assignment?.assetHint ?? "");
                const found = flat.find((item) => item.id === matchedId);
                setSelectedAssetKey(found ? `${found.assetType}:${found.id}` : "");
              })
            : Promise.resolve(),
          needsDocs
            ? apiClient
                .get<{ items: DocumentSummary[] }>("/documents", {
                  query: { limit: 100 },
                  signal: ac.signal,
                })
                .then(({ data }) => {
                  if (ac.signal.aborted) return;
                  setDocumentOptions(data.items);
                  const singleHint =
                    plan.documentAnalysis?.documentHint ??
                    plan.askDocument?.documentHint ??
                    plan.shareDocument?.documentHint ??
                    "";
                  setSelectedDocId(matchByHint(data.items, singleHint));
                  const firstA = matchByHint(
                    data.items,
                    plan.compareDocuments?.documentAHint ?? "",
                  );
                  let firstB = matchByHint(data.items, plan.compareDocuments?.documentBHint ?? "");
                  if (firstB === firstA && data.items.length > 1) {
                    firstB = data.items.find((d) => d.id !== firstA)?.id ?? firstB;
                  }
                  setCompareDocAId(firstA);
                  setCompareDocBId(firstB);
                })
            : Promise.resolve(),
          needsNotifications
            ? apiClient
                .get<NotificationListResult>("/notifications", {
                  query: { unreadOnly: "true", limit: 10 },
                  signal: ac.signal,
                })
                .then(({ data }) => {
                  if (ac.signal.aborted) return;
                  setUnreadItems(data.items);
                  setUnreadCount(data.unreadCount);
                })
            : Promise.resolve(),
          needsWills
            ? Promise.all([
                apiClient.get<{ items: WillDraftSummary[] }>("/ai/will-generator/drafts", {
                  signal: ac.signal,
                }),
                apiClient.get<LegacyPlanOverview>("/legacy-plans", { signal: ac.signal }),
              ]).then(([draftsRes, plansRes]) => {
                if (ac.signal.aborted) return;
                setWillDraftOptions(draftsRes.data.items);
                const mapped = draftsRes.data.items.map((d) => ({ id: d.id, name: d.title }));
                setSelectedDraftId(matchByHint(mapped, plan.willAction?.draftHint ?? ""));
                setLegacyPlanTarget(plansRes.data.current ?? plansRes.data.plans[0] ?? null);
              })
            : Promise.resolve(),
          needsEaRequests
            ? apiClient
                .get<{ items: EmergencyRequest[] }>("/emergency-access/requests", {
                  signal: ac.signal,
                })
                .then(({ data }) => {
                  if (ac.signal.aborted) return;
                  const actionable = data.items.filter((r) => r.status === "VERIFIED");
                  setEaRequestOptions(actionable);
                  setSelectedEaRequestId(actionable[0]?.id ?? "");
                })
            : Promise.resolve(),
          needsVideos
            ? apiClient
                .get<VideoListResult>("/videos", { query: { limit: 100 }, signal: ac.signal })
                .then(({ data }) => {
                  if (ac.signal.aborted) return;
                  setVideoOptions(data.items);
                  const mapped = data.items.map((v) => ({ id: v.id, name: v.title }));
                  setSelectedVideoId(matchByHint(mapped, plan.assignVideo?.videoHint ?? ""));
                })
            : Promise.resolve(),
        ]);
      } catch {
        // Inline validation handles empty pickers cleanly if a fetch fails.
      } finally {
        if (!ac.signal.aborted) setLoadingContext(false);
      }
    };
    void load();
    return () => {
      ac.abort();
    };
  }, [
    needsAssets,
    needsBeneficiaries,
    needsContext,
    needsDocs,
    needsEaRequests,
    needsNotifications,
    needsVideos,
    needsWills,
    plan.askDocument?.documentHint,
    plan.assignVideo?.beneficiaryHint,
    plan.assignVideo?.videoHint,
    plan.assignment?.assetHint,
    plan.assignment?.assetType,
    plan.assignment?.beneficiaryHint,
    plan.compareDocuments?.documentAHint,
    plan.compareDocuments?.documentBHint,
    plan.documentAnalysis?.documentHint,
    plan.emergencyContact?.beneficiaryHint,
    plan.inviteBeneficiary?.beneficiaryHint,
    plan.shareDocument?.beneficiaryHint,
    plan.shareDocument?.documentHint,
    plan.willAction?.draftHint,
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

  const currentConfirmParams = (): Record<string, unknown> => {
    if (plan.kind === "dms_control") return { action: dmsControlMode };
    if (plan.kind === "will_action") return { action: willActionMode };
    if (plan.kind === "emergency_decision") return { decision: eaDecision };
    if (plan.kind === "export_account") return { format: exportFormat };
    return {};
  };

  const runAction = async (fallbackMsg: string, work: () => Promise<void>) => {
    if (confirmationSpent) {
      setErrorMsg(
        "This confirmation was already used. Ask the copilot to prepare this action again.",
      );
      return;
    }
    setErrorMsg(null);
    setMfaSetupRequired(false);
    setExecuting(true);
    let consumedThisAttempt = false;
    try {
      await reverified(async () => {
        if (plan.confirmationToken && SENSITIVE_COPILOT_KINDS.has(plan.kind)) {
          await apiClient.post("/ai/assistant/confirm", {
            confirmationToken: plan.confirmationToken,
            kind: plan.kind,
            params: currentConfirmParams(),
          });
          consumedThisAttempt = true;
          setConfirmationSpent(true);
        }
        await work();
      });
    } catch (error) {
      if (isReverificationCancelled(error)) {
        setErrorMsg("Verification cancelled — nothing was changed.");
        return;
      }
      if (error instanceof ApiError && error.isMfaSetupRequired) {
        setMfaSetupRequired(true);
      }
      const rawMessage = error instanceof ApiError ? error.message : fallbackMsg;
      const message = consumedThisAttempt
        ? `${rawMessage} Ask the copilot to prepare this action again to retry.`
        : rawMessage;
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
    if (eaPlanSections.length === 0) {
      setErrorMsg(
        "Select at least one plan section to share, or configure documents/assets on Emergency Access.",
      );
      return;
    }
    const parsedHours = Number(eaTimeoutHours);
    if (
      eaTimeoutRule !== "WAIT" &&
      (!Number.isInteger(parsedHours) || parsedHours < 1 || parsedHours > 168)
    ) {
      setErrorMsg("Enter whole timeout hours between 1 and 168.");
      return;
    }
    const hours = eaTimeoutRule === "WAIT" ? null : parsedHours;

    await runAction("Could not configure emergency contact.", async () => {
      await apiClient.post("/emergency-access/contacts", {
        beneficiaryId: eaBeneficiaryId,
        accessScope: {
          documents: [],
          assets: [],
          videos: [],
          planSections: eaPlanSections,
        },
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
      if (existingEvents.length >= 50) {
        throw new ApiError(422, {
          code: "VALIDATION_ERROR",
          message:
            "You can keep up to 50 life events. Remove an older one on the Life Events page first.",
        });
      }
      const newEvent: StoredLifeEvent = {
        id: `evt-${crypto.randomUUID().slice(0, 12)}`,
        type: lifeEventType,
        occurredOn: lifeEventDate.trim() || null,
        recordedAt: new Date().toISOString(),
        done: [],
      };
      await apiClient.patch("/users/me/preferences", {
        preferences: { lifeEvents: [newEvent, ...existingEvents] },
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

  const executeWillAction = async () => {
    setErrorMsg(null);
    const isPlanAction = willActionMode === "finalize_plan" || willActionMode === "export_plan_pdf";
    if (!isPlanAction) {
      const draft = willDraftOptions.find((d) => d.id === selectedDraftId);
      if (!draft) {
        setErrorMsg("Select an AI will draft first.");
        return;
      }
      await runAction("Could not update AI will draft.", async () => {
        if (willActionMode === "confirm") {
          if (!draft.currentVersionId) throw new Error("Draft has no active version.");
          const { data } = await apiClient.post<WillDraftDetail>(
            `/ai/will-generator/drafts/${draft.id}/confirm`,
            { confirmed: true, versionId: draft.currentVersionId },
          );
          setReceipt({
            kind: "will_action",
            mode: "confirm",
            label: `${data.title} confirmed`,
            draftId: data.id,
          });
          toast.success("AI will draft confirmed.");
        } else if (willActionMode === "regenerate") {
          const { data } = await apiClient.post<WillDraftDetail>(
            `/ai/will-generator/drafts/${draft.id}/regenerate`,
            {
              instructions: willActionNotes.trim(),
              jurisdiction: willActionJurisdiction.trim(),
            },
          );
          setReceipt({
            kind: "will_action",
            mode: "regenerate",
            label: `${data.title} (v${data.currentVersion?.versionNumber ?? draft.versionCount + 1}) regenerated`,
            draftId: data.id,
          });
          toast.success("Regenerated AI will draft.");
        } else {
          const { data } = await apiClient.download(`/ai/will-generator/drafts/${draft.id}/export`);
          downloadFile(
            data.blob,
            data.filename ?? `legacyvault-ai-will-${draft.id.slice(0, 8)}.pdf`,
          );
          setReceipt({
            kind: "will_action",
            mode: "export_pdf",
            label: `Downloaded PDF for ${draft.title}`,
            draftId: draft.id,
          });
          toast.success("Downloaded draft PDF.");
        }
        onExecuted?.("will_action");
      });
      return;
    }

    if (!legacyPlanTarget) {
      setErrorMsg("No Legacy Plan found in your vault yet.");
      return;
    }
    await runAction("Could not complete Legacy Plan action.", async () => {
      if (willActionMode === "finalize_plan") {
        const { data } = await apiClient.post<{ planId: string; versionId: string }>(
          `/legacy-plans/${legacyPlanTarget.id}/finalize`,
          {
            confirmed: true,
            lockVersion: legacyPlanTarget.lockVersion,
            acknowledgeIncomplete: ackIncompletePlan,
          },
        );
        setReceipt({
          kind: "will_action",
          mode: "finalize_plan",
          label: `Legacy Plan v${legacyPlanTarget.version} finalized`,
          planId: data.planId,
        });
        toast.success("Legacy Plan finalized.");
      } else {
        const { data } = await apiClient.download(`/legacy-plans/${legacyPlanTarget.id}/pdf`);
        downloadFile(data.blob, data.filename ?? "legacyvault-will.pdf");
        setReceipt({
          kind: "will_action",
          mode: "export_plan_pdf",
          label: "Downloaded formatted Legacy Plan PDF",
          planId: legacyPlanTarget.id,
        });
        toast.success("Downloaded Legacy Plan PDF.");
      }
      onExecuted?.("will_action");
    });
  };

  const executeCompareDocuments = async () => {
    setErrorMsg(null);
    if (!compareDocAId || !compareDocBId || compareDocAId === compareDocBId) {
      setErrorMsg("Select two different documents to compare.");
      return;
    }
    await runAction("Could not compare documents.", async () => {
      const { data } = await apiClient.post<DocumentComparisonResult>("/ai/documents/compare", {
        documentIds: [compareDocAId, compareDocBId],
      });
      setReceipt({
        kind: "compare_documents",
        title: data.documents.map((d) => d.name).join(" vs "),
        summary: data.data.summary,
        conflictCount: data.data.conflicts.length,
        diffCount: data.data.differences.length,
      });
      toast.success("Document comparison ready.");
      onExecuted?.("compare_documents");
    });
  };

  const executeAskDocument = async () => {
    setErrorMsg(null);
    if (!selectedDocId) {
      setErrorMsg("Select a document first.");
      return;
    }
    const q = askQuestion.trim();
    if (!q) {
      setErrorMsg("Enter a question about this document.");
      return;
    }
    setStreamPreview("");
    await runAction("Could not answer question from document.", async () => {
      let answer = "";
      await streamAI(
        `/ai/documents/${selectedDocId}/ask`,
        { question: q, history: [] },
        {
          onDelta: (chunk) => {
            answer += chunk;
            setStreamPreview(answer);
          },
        },
      );
      const docObj = documentOptions.find((d) => d.id === selectedDocId);
      setReceipt({
        kind: "ask_document",
        documentName: docObj?.name ?? "Document",
        answer: answer.trim() || "Done.",
      });
      onExecuted?.("ask_document");
    });
  };

  const executeShareDocument = async () => {
    setErrorMsg(null);
    if (!selectedDocId || !selectedBeneficiaryId) {
      setErrorMsg("Select both a document and a beneficiary.");
      return;
    }
    await runAction("Could not share document.", async () => {
      const { data } = await apiClient.post<{ accessEmailSent: boolean }>(
        `/documents/${selectedDocId}/share`,
        { beneficiaryId: selectedBeneficiaryId, confirmed: true },
      );
      const docObj = documentOptions.find((d) => d.id === selectedDocId);
      const benObj = beneficiaryOptions.find((b) => b.id === selectedBeneficiaryId);
      setReceipt({
        kind: "share_document",
        documentName: docObj?.name ?? "Document",
        beneficiaryName: benObj?.name ?? "Beneficiary",
        emailSent: Boolean(data.accessEmailSent),
      });
      toast.success("Document shared.");
      onExecuted?.("share_document");
    });
  };

  const executeAdvisorReview = async () => {
    setErrorMsg(null);
    const parsed = createAdvisorReviewBodySchema.safeParse({
      advisorName,
      advisorEmail,
      advisorRole,
      expiresInDays: Number(advisorDays) || 14,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Check advisor details.");
      return;
    }
    await runAction("Could not create advisor review link.", async () => {
      const { data } = await apiClient.post<CreateAdvisorReviewResult>(
        "/advisor/reviews",
        parsed.data,
      );
      setReceipt({
        kind: "advisor_review",
        advisorName: data.review.advisorName,
        role: data.review.advisorRole,
        shareUrl: data.shareUrl,
      });
      toast.success("Advisor review link created.");
      onExecuted?.("advisor_review");
    });
  };

  const executeInviteBeneficiary = async () => {
    setErrorMsg(null);
    if (!selectedBeneficiaryId) {
      setErrorMsg("Select a beneficiary first.");
      return;
    }
    await runAction("Could not send beneficiary invite.", async () => {
      const { data } = await apiClient.post<{ emailSent: boolean }>(
        `/beneficiaries/${selectedBeneficiaryId}/invite`,
      );
      const benObj = beneficiaryOptions.find((b) => b.id === selectedBeneficiaryId);
      setReceipt({
        kind: "invite_beneficiary",
        name: benObj?.name ?? "Beneficiary",
        emailSent: Boolean(data.emailSent),
      });
      toast.success("Portal invitation sent.");
      onExecuted?.("invite_beneficiary");
    });
  };

  const executeDmsControl = () =>
    runAction("Could not update Dead Man's Switch.", async () => {
      const endpoint =
        dmsControlMode === "cancel_escalation" ? "cancel-escalation" : dmsControlMode;
      await apiClient.post(`/dead-man-switch/${endpoint}`, { confirmed: true });
      setReceipt({ kind: "dms_control", action: dmsControlMode });
      toast.success("Dead Man's Switch updated.");
      onExecuted?.("dms_control");
    });

  const executeEmergencyDecision = async () => {
    setErrorMsg(null);
    if (!selectedEaRequestId) {
      setErrorMsg("No verified emergency access request awaiting decision.");
      return;
    }
    await runAction("Could not record emergency access decision.", async () => {
      await apiClient.post(`/emergency-access/requests/${selectedEaRequestId}/decide`, {
        decision: eaDecision,
        confirmed: true,
      });
      const req = eaRequestOptions.find((r) => r.id === selectedEaRequestId);
      setReceipt({
        kind: "emergency_decision",
        decision: eaDecision,
        requesterEmail: req?.requesterEmail ?? "requester",
      });
      toast.success(
        eaDecision === "APPROVE" ? "Emergency request approved." : "Emergency request denied.",
      );
      onExecuted?.("emergency_decision");
    });
  };

  const executeExportAccount = () =>
    runAction("Could not export account data.", async () => {
      const { data } = await apiClient.download("/users/me/export", {
        query: { format: exportFormat },
      });
      const fallback = `legacyvault-export.${exportFormat === "csv" ? "zip" : "xlsx"}`;
      const filename = data.filename ?? fallback;
      downloadFile(data.blob, filename);
      setReceipt({ kind: "export_account", format: exportFormat, filename });
      toast.success(`Downloaded ${filename}.`);
      onExecuted?.("export_account");
    });

  const executeAssignVideo = async () => {
    setErrorMsg(null);
    if (!selectedVideoId || !selectedBeneficiaryId) {
      setErrorMsg("Select both a video message and a beneficiary.");
      return;
    }
    await runAction("Could not assign video to beneficiary.", async () => {
      await apiClient.post(`/videos/${selectedVideoId}/assign`, {
        beneficiaryId: selectedBeneficiaryId,
        confirmed: true,
      });
      const videoObj = videoOptions.find((v) => v.id === selectedVideoId);
      const benObj = beneficiaryOptions.find((b) => b.id === selectedBeneficiaryId);
      setReceipt({
        kind: "assign_video",
        videoTitle: videoObj?.title ?? "Video message",
        beneficiaryName: benObj?.name ?? "Beneficiary",
      });
      toast.success("Video assigned to beneficiary.");
      onExecuted?.("assign_video");
    });
  };

  const confirmAction = () => {
    if (executing || receipt || dismissed) return;
    const runners: Partial<Record<CopilotCommandKind, () => unknown>> = {
      generate_will_draft: executeWillDraft,
      will_action: executeWillAction,
      create_beneficiary: executeCreateBeneficiary,
      invite_beneficiary: executeInviteBeneficiary,
      create_asset: executeCreateAsset,
      dms_check_in: executeDmsCheckIn,
      dms_control: executeDmsControl,
      assign_beneficiary: executeAssignBeneficiary,
      create_emergency_contact: executeCreateEmergencyContact,
      emergency_decision: executeEmergencyDecision,
      record_life_event: executeRecordLifeEvent,
      notifications_action: executeMarkNotificationsRead,
      analyze_document: executeAnalyzeDocument,
      compare_documents: executeCompareDocuments,
      ask_document: executeAskDocument,
      share_document: executeShareDocument,
      advisor_review: executeAdvisorReview,
      export_account: executeExportAccount,
      assign_video: executeAssignVideo,
    };
    void runners[plan.kind]?.();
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
    const allowVoiceConfirm = !SENSITIVE_COPILOT_KINDS.has(plan.kind);
    onRegisterPending({
      confirm: () => {
        if (!allowVoiceConfirm) return;
        confirmRef.current();
      },
      cancel: () => setDismissed(true),
      allowVoiceConfirm,
      kind: plan.kind,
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
              {receipt.kind === "will_action" && (
                <>
                  <p className="font-medium text-foreground">{receipt.label}</p>
                  <p className="text-muted-foreground">
                    {receipt.mode === "finalize_plan"
                      ? "Immutable version saved in your Legacy Plan."
                      : receipt.mode === "confirm"
                        ? "Confirmed and locked in AI Will Studio."
                        : "Ready in your vault."}
                  </p>
                </>
              )}
              {receipt.kind === "compare_documents" && (
                <>
                  <p className="font-medium text-foreground">Compared: {receipt.title}</p>
                  <p className="text-muted-foreground">{receipt.summary}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {receipt.diffCount} difference{receipt.diffCount === 1 ? "" : "s"} ·{" "}
                    {receipt.conflictCount} conflict{receipt.conflictCount === 1 ? "" : "s"}
                  </p>
                </>
              )}
              {receipt.kind === "ask_document" && (
                <>
                  <p className="font-medium text-foreground">Answer from {receipt.documentName}</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{receipt.answer}</p>
                </>
              )}
              {receipt.kind === "share_document" && (
                <>
                  <p className="font-medium text-foreground">
                    Shared {receipt.documentName} with {receipt.beneficiaryName}
                  </p>
                  <p className="text-muted-foreground">
                    {receipt.emailSent
                      ? "Access link notice sent by email."
                      : "Share assignment recorded."}
                  </p>
                </>
              )}
              {receipt.kind === "advisor_review" && (
                <>
                  <p className="font-medium text-foreground">
                    Advisor review created for {receipt.advisorName} (
                    {receipt.role === "EXECUTOR" ? "Executor" : "Legal advisor"})
                  </p>
                  <p className="font-mono text-[10px] [overflow-wrap:anywhere] break-words text-muted-foreground">
                    {receipt.shareUrl}
                  </p>
                </>
              )}
              {receipt.kind === "invite_beneficiary" && (
                <>
                  <p className="font-medium text-foreground">Invited {receipt.name}</p>
                  <p className="text-muted-foreground">
                    {receipt.emailSent
                      ? "Portal invitation email sent."
                      : "Invitation recorded (mail delivery unavailable)."}
                  </p>
                </>
              )}
              {receipt.kind === "dms_control" && (
                <>
                  <p className="font-medium text-foreground">
                    Dead Man&apos;s Switch:{" "}
                    {receipt.action === "pause"
                      ? "paused"
                      : receipt.action === "resume"
                        ? "resumed"
                        : "escalation cancelled"}
                  </p>
                  <p className="text-muted-foreground">
                    {receipt.action === "cancel_escalation"
                      ? "Any pending release links were revoked and the switch returned to Active."
                      : receipt.action === "pause"
                        ? "No inactivity reminders will fire while paused."
                        : "Check-in countdown restarted."}
                  </p>
                </>
              )}
              {receipt.kind === "emergency_decision" && (
                <>
                  <p className="font-medium text-foreground">
                    Emergency request {receipt.decision === "APPROVE" ? "approved" : "denied"}
                  </p>
                  <p className="text-muted-foreground">Requester: {receipt.requesterEmail}</p>
                </>
              )}
              {receipt.kind === "export_account" && (
                <>
                  <p className="font-medium text-foreground">Export downloaded</p>
                  <p className="text-muted-foreground">
                    Saved {receipt.filename} ({receipt.format.toUpperCase()}).
                  </p>
                </>
              )}
              {receipt.kind === "assign_video" && (
                <>
                  <p className="font-medium text-foreground">
                    Assigned &ldquo;{receipt.videoTitle}&rdquo; to {receipt.beneficiaryName}
                  </p>
                  <p className="text-muted-foreground">Video scope updated cleanly.</p>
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
            {receipt.kind === "will_action" && (
              <>
                <Button
                  type="button"
                  size="xs"
                  onClick={() =>
                    openRoute(
                      receipt.draftId
                        ? `/ai/will-generator?draftId=${receipt.draftId}`
                        : "/legacy-plan",
                      onNavigate,
                    )
                  }
                >
                  {receipt.draftId ? "Open in Will Studio" : "Open Legacy Plan"}{" "}
                  <ArrowRight className="size-3" aria-hidden />
                </Button>
                {receipt.draftId && receipt.mode !== "export_pdf" && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={exportingPdf}
                    onClick={() => void downloadWillPdf(receipt.draftId!)}
                  >
                    <Download className="size-3" aria-hidden /> Download Draft PDF
                  </Button>
                )}
              </>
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
            {RECEIPT_LINKS[receipt.kind] && (
              <Button
                type="button"
                size="xs"
                onClick={() => openRoute(RECEIPT_LINKS[receipt.kind]!.route, onNavigate)}
              >
                {RECEIPT_LINKS[receipt.kind]!.label} <ArrowRight className="size-3" aria-hidden />
              </Button>
            )}
            {receipt.kind === "advisor_review" && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(receipt.shareUrl);
                  toast.success("Copied advisor review link.");
                }}
              >
                <Copy className="size-3" aria-hidden /> Copy Link
              </Button>
            )}
            {onSpeakText &&
              (receipt.kind === "analyze_document" ||
                receipt.kind === "compare_documents" ||
                receipt.kind === "ask_document") && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    onSpeakText(
                      `doc-${uid}`,
                      receipt.kind === "analyze_document"
                        ? receipt.preview
                        : receipt.kind === "compare_documents"
                          ? receipt.summary
                          : receipt.answer,
                    )
                  }
                >
                  <Volume2 className="size-3" aria-hidden /> Read result
                </Button>
              )}
          </div>
        </div>
      )}

      {showConfirmForm && (
        <div className="space-y-3 rounded-xl border border-brand-purple/30 bg-background/70 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              {renderHeaderIcon(plan.kind)}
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
              <fieldset className="space-y-1.5 sm:col-span-2">
                <legend className="text-[11px] font-medium">
                  Plan sections to share (at least 1 required)
                </legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                  {[
                    ["personal-details", "Personal details"],
                    ["family-information", "Family info"],
                    ["beneficiaries", "Beneficiaries"],
                    ["special-wishes", "Special wishes"],
                  ].map(([value, label]) => (
                    <label key={value} className="inline-flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={eaPlanSections.includes(value!)}
                        onChange={(e) =>
                          setEaPlanSections((prev) =>
                            e.target.checked
                              ? [...prev, value!]
                              : prev.filter((item) => item !== value),
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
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

          {plan.kind === "will_action" && (
            <div className="space-y-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Will action</Label>
                <select
                  aria-label="Will action"
                  disabled={Boolean(plan.confirmationToken)}
                  title={
                    plan.confirmationToken
                      ? "Locked to match your confirmation. Re-run the command to change."
                      : undefined
                  }
                  value={willActionMode}
                  onChange={(e) => setWillActionMode(e.target.value as WillActionMode)}
                  className={SELECT_CLS}
                >
                  <option value="confirm">Confirm AI Will Draft</option>
                  <option value="regenerate">Regenerate AI Will Draft</option>
                  <option value="export_pdf">Download AI Will Draft PDF</option>
                  <option value="finalize_plan">Finalize Legacy Plan</option>
                  <option value="export_plan_pdf">Download Legacy Plan PDF</option>
                </select>
              </div>
              {willActionMode !== "finalize_plan" && willActionMode !== "export_plan_pdf" ? (
                <>
                  <div className="space-y-1">
                    <Label className="text-[11px]">AI Will Draft</Label>
                    <select
                      aria-label="AI Will Draft"
                      disabled={loadingContext}
                      value={selectedDraftId}
                      onChange={(e) => setSelectedDraftId(e.target.value)}
                      className={SELECT_CLS}
                    >
                      {willDraftOptions.length === 0 ? (
                        <option value="">
                          {loadingContext ? "Loading drafts…" : "No AI will drafts found"}
                        </option>
                      ) : (
                        willDraftOptions.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} ({d.status.toLowerCase()})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  {willActionMode === "regenerate" && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        aria-label="Revision instructions"
                        value={willActionNotes}
                        onChange={(e) => setWillActionNotes(e.target.value)}
                        placeholder="Revision instructions (optional)"
                        className="h-8 text-xs"
                      />
                      <Input
                        aria-label="Jurisdiction"
                        value={willActionJurisdiction}
                        onChange={(e) => setWillActionJurisdiction(e.target.value)}
                        placeholder="Jurisdiction (optional)"
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-1.5 text-[11px] text-muted-foreground">
                  <p>
                    {loadingContext
                      ? "Loading Legacy Plan…"
                      : legacyPlanTarget
                        ? `Target plan: v${legacyPlanTarget.version} (${legacyPlanTarget.status.toLowerCase()})`
                        : "No Legacy Plan draft found yet."}
                  </p>
                  {willActionMode === "finalize_plan" && (
                    <label className="flex items-center gap-2 text-foreground">
                      <input
                        type="checkbox"
                        checked={ackIncompletePlan}
                        onChange={(e) => setAckIncompletePlan(e.target.checked)}
                      />
                      Acknowledge incomplete optional sections (if any)
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {plan.kind === "compare_documents" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">First document</Label>
                <select
                  aria-label="First document"
                  disabled={loadingContext}
                  value={compareDocAId}
                  onChange={(e) => setCompareDocAId(e.target.value)}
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
                <Label className="text-[11px]">Second document</Label>
                <select
                  aria-label="Second document"
                  disabled={loadingContext}
                  value={compareDocBId}
                  onChange={(e) => setCompareDocBId(e.target.value)}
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
            </div>
          )}

          {plan.kind === "ask_document" && (
            <div className="space-y-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Vault document</Label>
                <select
                  aria-label="Vault document"
                  disabled={loadingContext}
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {documentOptions.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Question</Label>
                <Input
                  aria-label="Document question"
                  value={askQuestion}
                  onChange={(e) => setAskQuestion(e.target.value)}
                  placeholder="Ask a grounded question about this file…"
                  className="h-8 text-xs"
                />
              </div>
              {streamPreview && (
                <p className="rounded-lg border border-border/60 bg-surface/60 p-2 text-[11px] whitespace-pre-wrap">
                  {streamPreview}
                </p>
              )}
            </div>
          )}

          {plan.kind === "share_document" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Vault document</Label>
                <select
                  aria-label="Document to share"
                  disabled={loadingContext}
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {documentOptions.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Beneficiary</Label>
                <select
                  aria-label="Share with beneficiary"
                  disabled={loadingContext}
                  value={selectedBeneficiaryId}
                  onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {beneficiaryOptions.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.relationship})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {plan.kind === "advisor_review" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Advisor / executor name</Label>
                <Input
                  value={advisorName}
                  onChange={(e) => setAdvisorName(e.target.value)}
                  placeholder="Adv. Arjun Mehta"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Email address</Label>
                <Input
                  type="email"
                  value={advisorEmail}
                  onChange={(e) => setAdvisorEmail(e.target.value)}
                  placeholder="advisor@example.com"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Role</Label>
                <select
                  aria-label="Advisor role"
                  value={advisorRole}
                  onChange={(e) => setAdvisorRole(e.target.value as AdvisorRole)}
                  className={SELECT_CLS}
                >
                  {ADVISOR_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r === "EXECUTOR" ? "Executor" : "Legal advisor"}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Expires in (days)</Label>
                <Input
                  value={advisorDays}
                  onChange={(e) => setAdvisorDays(e.target.value)}
                  placeholder="14"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}

          {plan.kind === "invite_beneficiary" && (
            <div className="space-y-1">
              <Label className="text-[11px]">Beneficiary</Label>
              <select
                aria-label="Beneficiary to invite"
                disabled={loadingContext}
                value={selectedBeneficiaryId}
                onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
                className={SELECT_CLS}
              >
                {beneficiaryOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          {plan.kind === "dms_control" && (
            <div className="space-y-1.5">
              <Label className="text-[11px]">Dead Man&apos;s Switch action</Label>
              <select
                aria-label="DMS control action"
                disabled={Boolean(plan.confirmationToken)}
                title={
                  plan.confirmationToken
                    ? "Locked to match your confirmation. Re-run the command to change."
                    : undefined
                }
                value={dmsControlMode}
                onChange={(e) => setDmsControlMode(e.target.value as DmsControlMode)}
                className={SELECT_CLS}
              >
                <option value="pause">Pause countdown</option>
                <option value="resume">Resume countdown</option>
                <option value="cancel_escalation">Cancel escalation / revoke release</option>
              </select>
              <p className="text-[11px] text-muted-foreground">
                {dmsControlMode === "cancel_escalation"
                  ? "Revokes any issued DMS release links and returns the switch to Active (requires step-up verification)."
                  : dmsControlMode === "pause"
                    ? "Pauses deadlines and warnings until resumed."
                    : "Resumes monitoring and restarts your next check-in window."}
              </p>
            </div>
          )}

          {plan.kind === "emergency_decision" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Verified emergency request</Label>
                <select
                  aria-label="Emergency access request"
                  disabled={loadingContext}
                  value={selectedEaRequestId}
                  onChange={(e) => setSelectedEaRequestId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {eaRequestOptions.length === 0 ? (
                    <option value="">
                      {loadingContext
                        ? "Loading requests…"
                        : "No verified requests awaiting decision"}
                    </option>
                  ) : (
                    eaRequestOptions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.beneficiaryName} ({r.requesterEmail})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Decision</Label>
                <select
                  aria-label="Emergency decision"
                  disabled={Boolean(plan.confirmationToken)}
                  title={
                    plan.confirmationToken
                      ? "Locked to match your confirmation. Re-run the command to change."
                      : undefined
                  }
                  value={eaDecision}
                  onChange={(e) => setEaDecision(e.target.value as "APPROVE" | "DENY")}
                  className={SELECT_CLS}
                >
                  <option value="APPROVE">Approve & send access</option>
                  <option value="DENY">Deny request</option>
                </select>
              </div>
            </div>
          )}

          {plan.kind === "export_account" && (
            <div className="space-y-1">
              <Label className="text-[11px]">Export format</Label>
              <select
                aria-label="Export format"
                disabled={Boolean(plan.confirmationToken)}
                title={
                  plan.confirmationToken
                    ? "Locked to match your confirmation. Re-run the command to change."
                    : undefined
                }
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as "xlsx" | "csv")}
                className={SELECT_CLS}
              >
                <option value="xlsx">Excel Workbook (.xlsx)</option>
                <option value="csv">CSV Archive (.zip)</option>
              </select>
            </div>
          )}

          {plan.kind === "assign_video" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Video message</Label>
                <select
                  aria-label="Video message"
                  disabled={loadingContext}
                  value={selectedVideoId}
                  onChange={(e) => setSelectedVideoId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {videoOptions.length === 0 ? (
                    <option value="">
                      {loadingContext ? "Loading videos…" : "No videos in vault"}
                    </option>
                  ) : (
                    videoOptions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Beneficiary</Label>
                <select
                  aria-label="Assign video to beneficiary"
                  disabled={loadingContext}
                  value={selectedBeneficiaryId}
                  onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {beneficiaryOptions.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.relationship})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="space-y-1.5 text-[11px] text-destructive">
              <p className="flex items-start gap-1.5">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>{errorMsg}</span>
              </p>
              {mfaSetupRequired && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => openRoute("/settings?tab=security", onNavigate)}
                >
                  Set up two-factor authentication
                </Button>
              )}
            </div>
          )}

          {SENSITIVE_COPILOT_KINDS.has(plan.kind) && (
            <p className="flex items-start gap-1.5 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-[11px] text-muted-foreground">
              <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              <span>
                Security-sensitive action: review details and click Confirm directly with identity
                verification. Hands-free voice confirmation is disabled.
              </span>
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
              {CONFIRM_BUTTON_LABELS[plan.kind] ?? "Confirm & Execute"}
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
