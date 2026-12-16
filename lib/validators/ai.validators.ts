import { z } from "zod";

import { ADVISOR_ROLES } from "@/lib/validators/advisor.validators";
import { LIFE_EVENT_TYPES } from "@/lib/legacy-plan/life-events";
import { precheckUpload } from "@/lib/uploads/file-types";

/**
 * AI request and output schemas (ADR-008 § 1/§ 4, api-contracts.md § AI).
 *
 * Browser-safe: the chat and document panels validate what they send with the
 * same schemas the routes enforce, and render the same output shapes the
 * server re-validates on receipt from the model.
 */

/* ── Requests ─────────────────────────────────────────────────────────────── */

export const MAX_CHAT_MESSAGE_CHARS = 4_000;
/** Client-held, session-scoped history sent with each message (ADR-016 § 2). */
export const MAX_CHAT_HISTORY_TURNS = 20;
const MAX_HISTORY_TURN_CHARS = 8_000;

const chatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(MAX_HISTORY_TURN_CHARS),
});

/* ── Assistant attachments ────────────────────────────────────────────────── */

/**
 * Files attached to an assistant message are vault documents, referenced by
 * id: they arrive through the ordinary upload pipeline (private storage, size
 * and type checks) and the server re-checks ownership and type every time one
 * is used. The id is the only thing the browser sends — never a path or a URL.
 */
export const MAX_CHAT_ATTACHMENTS = 3;
/** Largest file sent to the model inline: an image, or a scan that needs OCR. */
export const MAX_AI_INLINE_BYTES = 20 * 1_048_576;

/**
 * The vault types the AI can read (a subset of lib/uploads/file-types.ts).
 * Legacy .doc/.xls are stored by the vault but have no safe parser here.
 */
export const AI_READABLE_MIME_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

export const AI_ATTACHMENT_ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt,.csv,.docx,.xlsx,.pptx," +
  [...AI_READABLE_MIME_TYPES].join(",");

export const AI_ATTACHMENT_TYPES_LABEL =
  "PDF, Word, Excel, PowerPoint, text, CSV, or images (JPEG, PNG, WebP, HEIC)";

/**
 * The browser's quick answer for a chosen file: the vault's own upload rules
 * first, then whether the AI can read it. The server enforces both again.
 */
export function precheckChatAttachment(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; mimeType: string } | { ok: false; reason: string } {
  const vault = precheckUpload("DOCUMENT", file);
  if (!vault.ok) return vault;
  if (!AI_READABLE_MIME_TYPES.has(vault.mimeType)) {
    return {
      ok: false,
      reason: `The AI can't read this file type. Attach ${AI_ATTACHMENT_TYPES_LABEL}.`,
    };
  }
  if (vault.mimeType.startsWith("image/") && file.size > MAX_AI_INLINE_BYTES) {
    return { ok: false, reason: "Images must be 20 MB or smaller for the AI to read them." };
  }
  return vault;
}

export const assistantMessageBodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Type a question first.")
    .max(MAX_CHAT_MESSAGE_CHARS, `Keep questions under ${MAX_CHAT_MESSAGE_CHARS} characters.`),
  history: z.array(chatTurnSchema).max(MAX_CHAT_HISTORY_TURNS).default([]),
  attachmentIds: z
    .array(z.uuid("Unknown attachment."))
    .max(MAX_CHAT_ATTACHMENTS, `Attach up to ${MAX_CHAT_ATTACHMENTS} files per message.`)
    .refine((ids) => new Set(ids).size === ids.length, "Each file can only be attached once.")
    .default([]),
});
export type AssistantMessageBody = z.infer<typeof assistantMessageBodySchema>;
export type ChatTurn = z.infer<typeof chatTurnSchema>;

export const DOCUMENT_ANALYSIS_ACTIONS = [
  "summary",
  "extract",
  "explain",
  "ocr",
  "translate",
] as const;
export type DocumentAnalysisAction = (typeof DOCUMENT_ANALYSIS_ACTIONS)[number];

export const TRANSLATION_LANGUAGES = [
  "English",
  "Hindi",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Arabic",
  "Bengali",
  "Chinese (Simplified)",
  "Japanese",
  "Tamil",
  "Telugu",
  "Marathi",
  "Gujarati",
  "Urdu",
] as const;

export const documentAnalyzeBodySchema = z
  .object({
    action: z.enum(DOCUMENT_ANALYSIS_ACTIONS),
    language: z.enum(TRANSLATION_LANGUAGES).optional(),
    /** Ignore a stored result and generate a new version. */
    regenerate: z.boolean().default(false),
  })
  .refine((body) => body.action !== "translate" || body.language, {
    message: "Choose a language to translate into.",
    path: ["language"],
  });
export type DocumentAnalyzeBody = z.infer<typeof documentAnalyzeBodySchema>;

export const documentAskBodySchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Type a question first.")
    .max(2_000, "Keep questions under 2,000 characters."),
  history: z.array(chatTurnSchema).max(10).default([]),
});
export type DocumentAskBody = z.infer<typeof documentAskBodySchema>;

export const documentCompareBodySchema = z
  .object({
    documentIds: z.tuple([z.uuid("Unknown document."), z.uuid("Unknown document.")]),
  })
  .refine((body) => body.documentIds[0] !== body.documentIds[1], {
    message: "Choose two different documents.",
    path: ["documentIds"],
  });
export type DocumentCompareBody = z.infer<typeof documentCompareBodySchema>;

export const documentIdParamSchema = z.object({ id: z.uuid("Unknown document.") });

/* ── Model outputs ────────────────────────────────────────────────────────── */

const sourced = <T extends z.ZodRawShape>(shape: T) =>
  z.object({ ...shape, source: z.string().describe("Section label, e.g. Page 2") });

export const confidenceSchema = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof confidenceSchema>;

export const documentSummarySchema = z.object({
  documentType: z.string(),
  executiveSummary: z.string(),
  detailedSummary: z.string(),
  keyPoints: z.array(z.string()),
  importantDates: z.array(sourced({ date: z.string(), description: z.string() })),
  importantAmounts: z.array(sourced({ amount: z.string(), description: z.string() })),
  people: z.array(sourced({ name: z.string(), role: z.string() })),
  organizations: z.array(sourced({ name: z.string(), role: z.string() })),
  clauses: z.array(sourced({ title: z.string(), summary: z.string() })),
  missingInformation: z.array(z.string()),
  confidence: confidenceSchema,
});
export type DocumentSummary = z.infer<typeof documentSummarySchema>;

export const documentExtractionSchema = z.object({
  documentType: z.string(),
  fields: z.array(sourced({ label: z.string(), value: z.string() })),
  referenceNumbers: z.array(sourced({ label: z.string(), value: z.string() })),
  names: z.array(sourced({ name: z.string(), role: z.string() })),
  dates: z.array(sourced({ date: z.string(), description: z.string() })),
  amounts: z.array(sourced({ amount: z.string(), description: z.string() })),
  confidence: confidenceSchema,
});
export type DocumentExtraction = z.infer<typeof documentExtractionSchema>;

export const documentComparisonSchema = z.object({
  summary: z.string(),
  similarities: z.array(z.string()),
  differences: z.array(
    z.object({ topic: z.string(), documentA: z.string(), documentB: z.string() }),
  ),
  conflicts: z.array(z.string()),
  confidence: confidenceSchema,
});
export type DocumentComparison = z.infer<typeof documentComparisonSchema>;

/* ── Copilot voice / command actions (Phase 1) ───────────────────────────── */

export const COPILOT_COMMAND_KINDS = [
  "answer",
  "navigate",
  "generate_will_draft",
  "will_action",
  "create_beneficiary",
  "invite_beneficiary",
  "create_asset",
  "assign_beneficiary",
  "dms_check_in",
  "dms_control",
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
] as const;
export type CopilotCommandKind = (typeof COPILOT_COMMAND_KINDS)[number];

/** Security-sensitive Copilot commands where hands-free spoken confirmation is blocked. */
export const SENSITIVE_COPILOT_KINDS: ReadonlySet<CopilotCommandKind> = new Set([
  "will_action",
  "dms_control",
  "dms_check_in",
  "emergency_decision",
  "share_document",
  "advisor_review",
  "export_account",
  "create_emergency_contact",
  "assign_beneficiary",
  "assign_video",
  "invite_beneficiary",
]);

export const COPILOT_COMMAND_ROUTES = [
  "/dashboard",
  "/ai/will-generator",
  "/beneficiaries",
  "/assets",
  "/assets/financial",
  "/assets/physical",
  "/assets/digital",
  "/dead-man-switch",
  "/documents",
  "/emergency-access",
  "/legacy-plan",
  "/legacy-plan/wizard",
  "/life-events",
  "/notifications",
  "/intelligence",
  "/actions",
  "/video-legacy",
  "/settings",
] as const;
export type CopilotCommandRoute = (typeof COPILOT_COMMAND_ROUTES)[number];

export const copilotCommandBodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Type or speak a command first.")
    .max(MAX_CHAT_MESSAGE_CHARS, `Keep commands under ${MAX_CHAT_MESSAGE_CHARS} characters.`),
  history: z.array(chatTurnSchema).max(MAX_CHAT_HISTORY_TURNS).default([]),
  currentPath: z.string().trim().max(120).optional(),
});
export type CopilotCommandBody = z.infer<typeof copilotCommandBodySchema>;

export const copilotWillDraftDraftParamsSchema = z.object({
  input: z.string().trim().max(5_000).default(""),
  instructions: z.string().trim().max(1_500).default(""),
  jurisdiction: z.string().trim().max(120).default(""),
});

export const copilotBeneficiaryDraftParamsSchema = z.object({
  name: z.string().trim().max(100).default(""),
  relationship: z.string().trim().max(60).default("Other"),
  email: z.string().trim().max(254).default(""),
  phone: z.string().trim().max(30).default(""),
  notes: z.string().trim().max(500).default(""),
});

export const copilotAssetDraftParamsSchema = z.object({
  assetType: z.enum(["financial", "physical", "digital"]),
  name: z.string().trim().max(120).default(""),
  category: z.string().trim().max(60).default("OTHER"),
  estimatedValue: z.number().nonnegative().max(1e15).nullable().default(null),
  currency: z.string().trim().max(10).default("INR"),
  institution: z.string().trim().max(120).default(""),
  location: z.string().trim().max(160).default(""),
  platform: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(500).default(""),
});

export const copilotAssignmentDraftParamsSchema = z.object({
  assetHint: z.string().trim().max(120).default(""),
  assetType: z.enum(["financial", "physical", "digital", ""]).default(""),
  beneficiaryHint: z.string().trim().max(100).default(""),
  allocationPercentage: z.number().min(0).max(100).nullable().default(null),
});

export const copilotEmergencyContactDraftParamsSchema = z.object({
  beneficiaryHint: z.string().trim().max(100).default(""),
  onTimeout: z.enum(["WAIT", "AUTO_GRANT", "DENY"]).default("WAIT"),
  timeoutHours: z.number().int().min(1).max(168).nullable().default(null),
});

export const copilotLifeEventDraftParamsSchema = z.object({
  eventType: z.enum(LIFE_EVENT_TYPES).default("FINANCIAL_CHANGE"),
  occurredOn: z.string().trim().max(20).default(""),
});

export const copilotNotificationsParamsSchema = z.object({
  markAllRead: z.boolean().default(false),
});

export const copilotDocumentAnalysisParamsSchema = z.object({
  documentHint: z.string().trim().max(120).default(""),
  action: z.enum(DOCUMENT_ANALYSIS_ACTIONS).default("summary"),
  language: z.string().trim().max(40).default(""),
});

export const copilotWillActionParamsSchema = z.object({
  action: z
    .enum(["confirm", "regenerate", "export_pdf", "finalize_plan", "export_plan_pdf"])
    .default("confirm"),
  draftHint: z.string().trim().max(120).default(""),
  instructions: z.string().trim().max(1_500).default(""),
  jurisdiction: z.string().trim().max(120).default(""),
  acknowledgeIncomplete: z.boolean().default(false),
});

export const copilotCompareDocumentsParamsSchema = z.object({
  documentAHint: z.string().trim().max(120).default(""),
  documentBHint: z.string().trim().max(120).default(""),
});

export const copilotAskDocumentParamsSchema = z.object({
  documentHint: z.string().trim().max(120).default(""),
  question: z.string().trim().max(2_000).default(""),
});

export const copilotShareDocumentParamsSchema = z.object({
  documentHint: z.string().trim().max(120).default(""),
  beneficiaryHint: z.string().trim().max(100).default(""),
});

export const copilotAdvisorReviewParamsSchema = z.object({
  advisorName: z.string().trim().max(120).default(""),
  advisorEmail: z.string().trim().max(254).default(""),
  advisorRole: z.enum(ADVISOR_ROLES).default("LEGAL_ADVISOR"),
  expiresInDays: z.number().int().min(1).max(30).default(14),
});

export const copilotInviteBeneficiaryParamsSchema = z.object({
  beneficiaryHint: z.string().trim().max(100).default(""),
});

export const copilotDmsControlParamsSchema = z.object({
  action: z.enum(["pause", "resume", "cancel_escalation"]).default("pause"),
});

export const copilotEmergencyDecisionParamsSchema = z.object({
  decision: z.enum(["APPROVE", "DENY"]).default("APPROVE"),
});

export const copilotExportAccountParamsSchema = z.object({
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
});

export const copilotAssignVideoParamsSchema = z.object({
  videoHint: z.string().trim().max(120).default(""),
  beneficiaryHint: z.string().trim().max(100).default(""),
});

export const copilotCommandPlanSchema = z.object({
  kind: z.enum(COPILOT_COMMAND_KINDS),
  reply: z.string().trim().min(1).max(3_000),
  actionSummary: z.string().trim().max(240).default(""),
  navigateRoute: z.enum(COPILOT_COMMAND_ROUTES).nullable().default(null),
  navigateLabel: z.string().trim().max(80).default(""),
  willDraft: copilotWillDraftDraftParamsSchema.nullable().default(null),
  willAction: copilotWillActionParamsSchema.nullable().default(null),
  beneficiary: copilotBeneficiaryDraftParamsSchema.nullable().default(null),
  inviteBeneficiary: copilotInviteBeneficiaryParamsSchema.nullable().default(null),
  asset: copilotAssetDraftParamsSchema.nullable().default(null),
  assignment: copilotAssignmentDraftParamsSchema.nullable().default(null),
  dmsControl: copilotDmsControlParamsSchema.nullable().default(null),
  emergencyContact: copilotEmergencyContactDraftParamsSchema.nullable().default(null),
  emergencyDecision: copilotEmergencyDecisionParamsSchema.nullable().default(null),
  lifeEvent: copilotLifeEventDraftParamsSchema.nullable().default(null),
  notifications: copilotNotificationsParamsSchema.nullable().default(null),
  documentAnalysis: copilotDocumentAnalysisParamsSchema.nullable().default(null),
  compareDocuments: copilotCompareDocumentsParamsSchema.nullable().default(null),
  askDocument: copilotAskDocumentParamsSchema.nullable().default(null),
  shareDocument: copilotShareDocumentParamsSchema.nullable().default(null),
  advisorReview: copilotAdvisorReviewParamsSchema.nullable().default(null),
  exportAccount: copilotExportAccountParamsSchema.nullable().default(null),
  assignVideo: copilotAssignVideoParamsSchema.nullable().default(null),
  missingFields: z.array(z.string().trim().min(1).max(160)).max(6).default([]),
  quickChips: z.array(z.string().trim().min(1).max(120)).max(4).default([]),
});
export type CopilotCommandPlan = z.infer<typeof copilotCommandPlanSchema>;
