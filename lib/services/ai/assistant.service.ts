import "server-only";

import { auth } from "@clerk/nextjs/server";

import { getAIProvider } from "@/lib/ai";
import { sealCopilotConfirmation, stripSecretsFromAiText } from "@/lib/ai/command-confirmation";
import {
  ASSISTANT_ATTACHMENT_RULES,
  ASSISTANT_SYSTEM,
  buildUserAddressLine,
  COPILOT_COMMAND_SYSTEM,
  PROMPT_VERSIONS,
} from "@/lib/ai/prompts";
import type { AIContentPart, AIStream, AIUsage } from "@/lib/ai/provider";
import { DIGITAL_CATEGORIES, FINANCIAL_CATEGORIES, PHYSICAL_CATEGORIES } from "@/lib/assets/meta";
import { audit } from "@/lib/audit/audit.service";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { assertAccountActive } from "@/lib/auth/require-user";
import { createServiceClient, createUserClient, type TypedSupabaseClient } from "@/lib/db/server";
import { computeCompleteness } from "@/lib/legacy-plan/completeness";
import { logger } from "@/lib/observability/logger";
import * as aiRepository from "@/lib/repositories/ai.repository";
import * as assetRepository from "@/lib/repositories/asset.repository";
import { dmsView } from "@/lib/client/dms-presentation";
import * as dmsRepository from "@/lib/repositories/dms.repository";
import * as planRepository from "@/lib/repositories/legacy-plan.repository";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import {
  describeForAssistant,
  loadLegacyContext,
  type LegacyServerContext,
} from "@/lib/services/intelligence.service";
import type { AIInteractionSummary, CopilotCommandResult } from "@/lib/types/ai";
import { CURRENCIES } from "@/lib/validators/asset.validators";
import { RELATIONSHIPS } from "@/lib/validators/beneficiary.validators";
import {
  copilotCommandPlanSchema,
  type AssistantMessageBody,
  type CopilotCommandBody,
  type CopilotCommandPlan,
} from "@/lib/validators/ai.validators";

import { loadAssistantAttachments } from "./document-ai.service";
import { toAIApiError } from "./errors";

/**
 * The AI assistant (ADR-008, ADR-016 § 2, api-contracts.md § AI).
 *
 * Conversation turns are session-scoped and client-held: the browser sends up
 * to 20 prior turns with each message, and the server stores neither the
 * message nor the reply — only a sanitized usage row.
 *
 * To personalise answers the model receives an *account overview* built here
 * from the caller's own rows: counts, completeness and gaps. No names, no
 * values, no document content, no secrets — data minimisation is the design,
 * not an afterthought.
 */
async function count(
  query: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const { count: value, error } = await query;
  if (error) throw error;
  return value ?? 0;
}

export async function buildAccountOverview(
  db: TypedSupabaseClient,
  user: AppUser,
): Promise<string> {
  const head = { count: "exact" as const, head: true };
  const [
    beneficiaries,
    financialIds,
    physicalIds,
    digitalIds,
    assignedRows,
    documents,
    videos,
    draft,
    latest,
    dms,
    emergencyContacts,
    trustedContacts,
  ] = await Promise.all([
    db.from("beneficiaries").select("id, status").eq("user_id", user.id).is("deleted_at", null),
    assetRepository.listIds(db, user.id, "FINANCIAL_ASSET"),
    assetRepository.listIds(db, user.id, "PHYSICAL_ASSET"),
    assetRepository.listIds(db, user.id, "DIGITAL_ASSET"),
    db.from("beneficiary_assignments").select("resource_id").eq("user_id", user.id),
    count(db.from("documents").select("id", head).eq("user_id", user.id).is("deleted_at", null)),
    count(
      db.from("video_messages").select("id", head).eq("user_id", user.id).is("deleted_at", null),
    ),
    planRepository.findDraft(db, user.id),
    planRepository.findLatest(db, user.id),
    dmsRepository.findForUser(db, user.id),
    count(
      db
        .from("emergency_access_configs")
        .select("id", head)
        .eq("user_id", user.id)
        .is("deleted_at", null),
    ),
    // RLS limits contacts to the caller's own switch.
    count(db.from("dead_man_switch_contacts").select("beneficiary_id", head)),
  ]);
  if (beneficiaries.error) throw beneficiaries.error;
  if (assignedRows.error) throw assignedRows.error;

  const beneficiaryRows = beneficiaries.data ?? [];
  const assigned = new Set((assignedRows.data ?? []).map((row) => row.resource_id));
  const allAssetIds = [...financialIds, ...physicalIds, ...digitalIds];
  const unassigned = allAssetIds.filter((id) => !assigned.has(id)).length;

  const plan = draft ?? latest;
  const completeness = plan
    ? computeCompleteness({
        stepsData: plan.stepsData,
        beneficiaries: beneficiaryRows,
        assets: [
          ...financialIds.map((id) => ({ id, kind: "FINANCIAL_ASSET" as const })),
          ...physicalIds.map((id) => ({ id, kind: "PHYSICAL_ASSET" as const })),
          ...digitalIds.map((id) => ({ id, kind: "DIGITAL_ASSET" as const })),
        ],
        documents: [],
      })
    : null;

  const lines = [
    "Account overview (counts only, from the user's own LegacyVault account):",
    plan
      ? `- Legacy plan: ${plan.status === "FINALIZED" ? `finalized (version ${plan.version})` : "draft in progress"}; ${completeness?.percent ?? 0}% of sections complete` +
        (completeness && completeness.incompleteSections.length
          ? `; incomplete: ${completeness.incompleteSections.map((key) => completeness.sections[key].title).join(", ")}`
          : "")
      : "- Legacy plan: not started",
    `- Beneficiaries: ${beneficiaryRows.length} (${beneficiaryRows.filter((b) => b.status === "ACTIVE").length} active, ${beneficiaryRows.filter((b) => b.status === "PENDING").length} pending)`,
    `- Assets: ${financialIds.length} financial, ${physicalIds.length} physical, ${digitalIds.length} digital; ${unassigned} with no beneficiary assigned`,
    `- Documents in the vault: ${documents}; video messages: ${videos}`,
    `- Dead Man's Switch (emergency release workflow): ${describeSwitch(dms, trustedContacts)}`,
    `- Emergency access contacts: ${emergencyContacts}`,
    `- Two-factor authentication: ${user.mfaEnabled ? "on" : "off"}`,
  ];
  return lines.join("\n");
}

/** Counts and settings only — never names, ids or what the items are. */
function describeSwitch(
  dms: Awaited<ReturnType<typeof dmsRepository.findForUser>>,
  trustedContacts: number,
): string {
  if (!dms || dms.status === "INACTIVE") return "not configured";
  const scope = dmsRepository.asScope(dms.release_scope);
  const label = dmsView(dms.status).label.toLowerCase();
  return [
    `state: ${label}`,
    `check-in every ${dms.check_in_frequency_days} days`,
    `inactivity threshold ${dms.inactivity_period_days} days`,
    `grace period ${dms.escalation_delay_hours} hours`,
    dms.status === "ACTIVE" && dms.next_check_in_at
      ? `next check-in due ${dms.next_check_in_at.slice(0, 10)}`
      : null,
    `${trustedContacts} trusted contact${trustedContacts === 1 ? "" : "s"}`,
    `release scope: ${scope.documents.length} documents, ${scope.assets.length} assets, ${scope.videos.length} videos, ${scope.planSections.length} plan sections`,
  ]
    .filter(Boolean)
    .join("; ");
}

/**
 * The route's rate-limit hit pays for the message and its first attachment;
 * each further attachment is one more document operation on the same `ai`
 * budget, so attaching files can never multiply the work a single hit buys.
 */
async function chargeExtraAttachments(user: AppUser, count: number): Promise<void> {
  for (let extra = 1; extra < count; extra++) {
    await enforceRateLimit({ policy: "ai", subject: user.id });
  }
}

function formatOverviewFromContext(ctx: LegacyServerContext, user: AppUser): string {
  const plan = ctx.planOverview.current;
  const activeBeneficiaries = ctx.beneficiaryStatuses.filter((b) => b.status === "ACTIVE").length;
  const pendingBeneficiaries = ctx.beneficiaryStatuses.filter((b) => b.status === "PENDING").length;
  const dmsSummary =
    !ctx.dms || ctx.dms.status === "INACTIVE"
      ? "not configured"
      : [
          `state: ${dmsView(ctx.dms.status).label.toLowerCase()}`,
          `check-in every ${ctx.dms.checkInFrequencyDays} days`,
          `inactivity threshold ${ctx.dms.inactivityPeriodDays} days`,
          `grace period ${ctx.dms.escalationDelayHours} hours`,
          ctx.dms.status === "ACTIVE" && ctx.dms.nextCheckInAt
            ? `next check-in due ${ctx.dms.nextCheckInAt.slice(0, 10)}`
            : null,
          `${ctx.dms.contacts.length} trusted contact${ctx.dms.contacts.length === 1 ? "" : "s"}`,
          `release scope: ${ctx.dms.releaseScope.documents.length} documents, ${ctx.dms.releaseScope.assets.length} assets, ${ctx.dms.releaseScope.videos.length} videos, ${ctx.dms.releaseScope.planSections.length} plan sections`,
        ]
          .filter(Boolean)
          .join("; ");

  return [
    "Account overview (counts only, from the user's own LegacyVault account):",
    plan
      ? `- Legacy plan: ${plan.status === "FINALIZED" ? `finalized (version ${plan.version})` : "draft in progress"}; ${ctx.completenessPercent ?? 0}% of sections complete` +
        (ctx.incompleteSectionTitles.length
          ? `; incomplete: ${ctx.incompleteSectionTitles.join(", ")}`
          : "")
      : "- Legacy plan: not started",
    `- Beneficiaries: ${ctx.snapshot.beneficiaries.total} (${activeBeneficiaries} active, ${pendingBeneficiaries} pending)`,
    `- Assets: ${ctx.assetTotals.financial} financial, ${ctx.assetTotals.physical} physical, ${ctx.assetTotals.digital} digital; ${ctx.unassignedAssetCount} with no beneficiary assigned`,
    `- Documents in the vault: ${ctx.snapshot.documents.total}; video messages: ${ctx.videoCount}`,
    `- Dead Man's Switch (emergency release workflow): ${dmsSummary}`,
    `- Emergency access contacts: ${ctx.snapshot.emergency.contacts}`,
    `- Two-factor authentication: ${user.mfaEnabled ? "on" : "off"}`,
  ].join("\n");
}

async function loadAssistantOverviewAndFindings(user: AppUser): Promise<{
  accountOverview: string;
  findings: string;
}> {
  try {
    const ctx = await loadLegacyContext(user);
    return {
      accountOverview: formatOverviewFromContext(ctx, user),
      findings: describeForAssistant(ctx.intelligence),
    };
  } catch (cause) {
    logger.warn({ err: cause }, "assistant legacy context unavailable");
    return {
      accountOverview: "Account overview: unavailable right now.",
      findings: "System-detected findings: unavailable right now.",
    };
  }
}

export async function streamAssistantReply(
  user: AppUser,
  body: AssistantMessageBody,
  correlationId: string,
  signal?: AbortSignal,
): Promise<{ stream: AIStream; onComplete: (usage: AIUsage) => Promise<void> }> {
  assertAccountActive(user);
  try {
    await chargeExtraAttachments(user, body.attachmentIds.length);

    const { accountOverview, findings } = await loadAssistantOverviewAndFindings(user);
    const overview = `${accountOverview}\n\n${findings}`;

    // Ownership and type are checked again here for every id.
    const attachments = await loadAssistantAttachments(user, body.attachmentIds, signal);
    const hasAttachments = attachments.documentIds.length > 0;
    const question: string | AIContentPart[] = hasAttachments
      ? [
          ...attachments.parts,
          {
            kind: "text",
            text: `The user's message about the attachments above:\n${body.message}`,
          },
        ]
      : body.message;

    const userAddress = buildUserAddressLine(user.name);
    const provider = getAIProvider();
    const stream = await provider.stream({
      system: [
        ASSISTANT_SYSTEM,
        hasAttachments ? ASSISTANT_ATTACHMENT_RULES : null,
        userAddress,
        overview,
      ]
        .filter(Boolean)
        .join("\n\n"),
      messages: [
        ...body.history.map((turn) => ({ role: turn.role, content: turn.content })),
        { role: "user", content: question },
      ],
      // Summaries of a whole document need more room than a chat answer.
      maxOutputTokens: hasAttachments ? 3_000 : 1_500,
      // Vault content may only go to providers approved for it.
      containsDocuments: hasAttachments,
      signal,
    });

    for (const documentId of attachments.documentIds) {
      await audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: "ai.assistant_attachment_read",
        resourceType: "document",
        resourceId: documentId,
        outcome: "SUCCESS",
        metadata: { provider: stream.provider },
        correlationId,
      });
    }

    return {
      stream,
      onComplete: async (usage) => {
        try {
          await aiRepository.insertInteraction(createServiceClient(), {
            userId: user.id,
            sessionType: "ASSISTANT",
            provider: stream.provider,
            model: stream.model,
            promptVersion: hasAttachments
              ? PROMPT_VERSIONS.assistantAttachments
              : PROMPT_VERSIONS.assistant,
            // How each file was read, never its name or content.
            inputSummary:
              `message · ${body.history.length} prior turns` +
              (hasAttachments
                ? ` · ${attachments.documentIds.length} attachments (${attachments.methods.join(", ")})${attachments.truncated ? " · truncated" : ""}`
                : ""),
            outputSummary: "reply streamed",
            tokenCount:
              usage.inputTokens === null && usage.outputTokens === null
                ? null
                : (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
          });
        } catch (cause) {
          logger.error({ err: cause }, "failed to record AI interaction");
        }
      },
    };
  } catch (error) {
    throw toAIApiError(error);
  }
}

/** The caller's sanitized usage records — never content (api-contracts.md § AI). */
export async function listInteractions(
  user: AppUser,
  limit = 20,
): Promise<{ items: AIInteractionSummary[] }> {
  const db = await createUserClient();
  const rows = await aiRepository.listInteractions(db, user.id, Math.min(Math.max(limit, 1), 50));
  return {
    items: rows.map((row) => ({
      id: row.id,
      sessionType: row.session_type,
      provider: row.provider,
      model: row.model,
      summary: row.output_summary,
      createdAt: row.created_at,
    })),
  };
}

const RELATIONSHIP_SYNONYMS: Record<string, (typeof RELATIONSHIPS)[number]> = {
  wife: "Spouse",
  husband: "Spouse",
  patni: "Spouse",
  pati: "Spouse",
  spouse: "Spouse",
  partner: "Partner",
  son: "Son",
  beta: "Son",
  daughter: "Daughter",
  beti: "Daughter",
  mother: "Parent",
  father: "Parent",
  mom: "Parent",
  dad: "Parent",
  maa: "Parent",
  papa: "Parent",
  parent: "Parent",
  brother: "Sibling",
  sister: "Sibling",
  bhai: "Sibling",
  behen: "Sibling",
  sibling: "Sibling",
  grandchild: "Grandchild",
  friend: "Friend",
  dost: "Friend",
  advisor: "Family advisor",
  "family advisor": "Family advisor",
  lawyer: "Legal representative",
  advocate: "Legal representative",
  "legal representative": "Legal representative",
};

function normalizeRelationship(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "Other";
  const matched = RELATIONSHIPS.find((r) => r.toLowerCase() === trimmed.toLowerCase());
  if (matched) return matched;
  return RELATIONSHIP_SYNONYMS[trimmed.toLowerCase()] ?? trimmed.slice(0, 60);
}

const CATEGORY_MAP = {
  financial: FINANCIAL_CATEGORIES.map((c) => c.value as string),
  physical: PHYSICAL_CATEGORIES.map((c) => c.value as string),
  digital: DIGITAL_CATEGORIES.map((c) => c.value as string),
} as const;

function normalizeAssetCategory(
  assetType: "financial" | "physical" | "digital",
  raw: string,
): string {
  const allowed = CATEGORY_MAP[assetType];
  const candidate = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (allowed.includes(candidate)) return candidate;
  const fuzzy = allowed.find((item) => item.includes(candidate) || candidate.includes(item));
  return fuzzy ?? "OTHER";
}

function normalizeCurrency(raw: string): string {
  const code = raw.trim().toUpperCase();
  return (CURRENCIES as readonly string[]).includes(code) ? code : "INR";
}

const DEFAULT_ROUTE_LABELS: Record<string, string> = {
  "/dashboard": "Open Dashboard",
  "/ai": "Open LegacyVault Copilot",
  "/ai/will-generator": "Open AI Will Studio",
  "/beneficiaries": "Open Beneficiaries",
  "/assets": "Open Asset Vault",
  "/assets/financial": "Open Financial Assets",
  "/assets/physical": "Open Physical Assets",
  "/assets/digital": "Open Digital Assets",
  "/dead-man-switch": "Open Dead Man's Switch",
  "/documents": "Open Document Vault",
  "/emergency-access": "Open Emergency Access",
  "/legacy-plan": "Open Legacy Plan",
  "/legacy-plan/wizard": "Open Will Wizard",
  "/life-events": "Open Life Events",
  "/notifications": "Open Notifications",
  "/intelligence": "Open Legacy Intelligence",
  "/actions": "Open Action Centre",
  "/video-legacy": "Open Video Legacy",
  "/settings": "Open Settings",
};

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Resolves a safe page label from `currentPath` without passing raw IDs or queries to the LLM. */
export function describeCurrentPath(rawPath?: string): string | null {
  if (!rawPath) return null;
  const pathOnly = rawPath.split(/[?#]/)[0]?.trim() ?? "";
  if (!pathOnly.startsWith("/")) return null;
  if (pathOnly.startsWith("/assets/")) {
    const seg = pathOnly.split("/")[2];
    if (seg === "financial" || seg === "physical" || seg === "digital") {
      return `Current page context: ${DEFAULT_ROUTE_LABELS[`/assets/${seg}`]?.replace(/^Open /, "")} (/assets/${seg})`;
    }
    return "Current page context: Asset Vault (/assets)";
  }
  const matched = DEFAULT_ROUTE_LABELS[pathOnly];
  return matched ? `Current page context: ${matched.replace(/^Open /, "")} (${pathOnly})` : null;
}

function sanitizeCommandPlan(
  plan: CopilotCommandPlan,
  originalMessage: string,
): CopilotCommandPlan {
  const base: CopilotCommandPlan = {
    ...plan,
    willDraft: null,
    willAction: null,
    beneficiary: null,
    inviteBeneficiary: null,
    asset: null,
    assignment: null,
    dmsControl: null,
    emergencyContact: null,
    emergencyDecision: null,
    lifeEvent: null,
    notifications: null,
    documentAnalysis: null,
    compareDocuments: null,
    askDocument: null,
    shareDocument: null,
    advisorReview: null,
    exportAccount: null,
    assignVideo: null,
  };

  switch (plan.kind) {
    case "navigate": {
      const route = plan.navigateRoute ?? "/dashboard";
      return {
        ...base,
        navigateRoute: route,
        navigateLabel: plan.navigateLabel.trim() || DEFAULT_ROUTE_LABELS[route] || "Open page",
      };
    }
    case "generate_will_draft": {
      const baseWill = plan.willDraft ?? {
        input: originalMessage,
        instructions: "",
        jurisdiction: "",
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Generate AI will draft",
        willDraft: {
          input: baseWill.input.trim() || originalMessage,
          instructions: baseWill.instructions.trim(),
          jurisdiction: baseWill.jurisdiction.trim(),
        },
      };
    }
    case "create_beneficiary": {
      const rawBen = plan.beneficiary ?? {
        name: "",
        relationship: "Other",
        email: "",
        phone: "",
        notes: "",
      };
      return {
        ...base,
        actionSummary:
          plan.actionSummary.trim() ||
          (rawBen.name ? `Add beneficiary ${rawBen.name}` : "Add beneficiary"),
        beneficiary: {
          ...rawBen,
          relationship: normalizeRelationship(rawBen.relationship),
          email: rawBen.email.trim().toLowerCase(),
        },
      };
    }
    case "create_asset": {
      const rawAsset = plan.asset ?? {
        assetType: "financial" as const,
        name: "",
        category: "OTHER",
        estimatedValue: null,
        currency: "INR",
        institution: "",
        location: "",
        platform: "",
        notes: "",
      };
      return {
        ...base,
        actionSummary:
          plan.actionSummary.trim() ||
          (rawAsset.name ? `Add ${rawAsset.assetType} asset ${rawAsset.name}` : "Add vault asset"),
        asset: {
          ...rawAsset,
          category: normalizeAssetCategory(rawAsset.assetType, rawAsset.category),
          currency: normalizeCurrency(rawAsset.currency),
        },
      };
    }
    case "dms_check_in":
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Record Dead Man's Switch check-in",
      };
    case "assign_beneficiary": {
      const rawAssign = plan.assignment ?? {
        assetHint: "",
        assetType: "" as const,
        beneficiaryHint: "",
        allocationPercentage: null,
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Assign beneficiary to asset",
        assignment: rawAssign,
      };
    }
    case "create_emergency_contact": {
      const rawEa = plan.emergencyContact ?? {
        beneficiaryHint: "",
        onTimeout: "WAIT" as const,
        timeoutHours: null,
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Configure emergency contact",
        emergencyContact: {
          ...rawEa,
          timeoutHours: rawEa.onTimeout === "WAIT" ? null : (rawEa.timeoutHours ?? 48),
        },
      };
    }
    case "record_life_event": {
      const rawEvt = plan.lifeEvent ?? {
        eventType: "FINANCIAL_CHANGE" as const,
        occurredOn: "",
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Record life event",
        lifeEvent: {
          eventType: rawEvt.eventType,
          occurredOn: ISO_DAY_RE.test(rawEvt.occurredOn.trim()) ? rawEvt.occurredOn.trim() : "",
        },
      };
    }
    case "notifications_action": {
      const rawNotif = plan.notifications ?? { markAllRead: false };
      return {
        ...base,
        actionSummary:
          plan.actionSummary.trim() ||
          (rawNotif.markAllRead ? "Mark all notifications read" : "Review unread notifications"),
        notifications: rawNotif,
      };
    }
    case "analyze_document": {
      const rawDoc = plan.documentAnalysis ?? {
        documentHint: "",
        action: "summary" as const,
        language: "",
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Analyze vault document",
        documentAnalysis: rawDoc,
      };
    }
    case "will_action": {
      const rawWill = plan.willAction ?? {
        action: "confirm" as const,
        draftHint: "",
        instructions: "",
        jurisdiction: "",
        acknowledgeIncomplete: false,
      };
      const summaryMap: Record<typeof rawWill.action, string> = {
        confirm: "Confirm AI will draft",
        regenerate: "Regenerate AI will draft",
        export_pdf: "Download AI will draft PDF",
        finalize_plan: "Finalize legacy plan",
        export_plan_pdf: "Download legacy plan PDF",
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || summaryMap[rawWill.action],
        willAction: rawWill,
      };
    }
    case "compare_documents": {
      const rawCmp = plan.compareDocuments ?? { documentAHint: "", documentBHint: "" };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Compare two vault documents",
        compareDocuments: rawCmp,
      };
    }
    case "ask_document": {
      const rawAsk = plan.askDocument ?? { documentHint: "", question: originalMessage };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Ask a vault document",
        askDocument: {
          documentHint: rawAsk.documentHint,
          question: rawAsk.question.trim() || originalMessage,
        },
      };
    }
    case "share_document": {
      const rawShare = plan.shareDocument ?? { documentHint: "", beneficiaryHint: "" };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Share document with beneficiary",
        shareDocument: rawShare,
      };
    }
    case "advisor_review": {
      const rawAdv = plan.advisorReview ?? {
        advisorName: "",
        advisorEmail: "",
        advisorRole: "LEGAL_ADVISOR" as const,
        expiresInDays: 14,
      };
      return {
        ...base,
        actionSummary:
          plan.actionSummary.trim() ||
          (rawAdv.advisorName
            ? `Invite advisor ${rawAdv.advisorName}`
            : "Create advisor review link"),
        advisorReview: {
          ...rawAdv,
          advisorEmail: rawAdv.advisorEmail.trim().toLowerCase(),
          expiresInDays: Math.min(Math.max(Math.round(rawAdv.expiresInDays || 14), 1), 30),
        },
      };
    }
    case "invite_beneficiary": {
      const rawInv = plan.inviteBeneficiary ?? { beneficiaryHint: "" };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Send beneficiary portal invite",
        inviteBeneficiary: rawInv,
      };
    }
    case "dms_control": {
      const rawDms = plan.dmsControl ?? { action: "pause" as const };
      const labels: Record<typeof rawDms.action, string> = {
        pause: "Pause Dead Man's Switch",
        resume: "Resume Dead Man's Switch",
        cancel_escalation: "Cancel Dead Man's Switch release escalation",
      };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || labels[rawDms.action],
        dmsControl: rawDms,
      };
    }
    case "emergency_decision": {
      const rawDec = plan.emergencyDecision ?? { decision: "APPROVE" as const };
      return {
        ...base,
        actionSummary:
          plan.actionSummary.trim() ||
          (rawDec.decision === "APPROVE"
            ? "Approve emergency access request"
            : "Deny emergency access request"),
        emergencyDecision: rawDec,
      };
    }
    case "export_account": {
      const rawExp = plan.exportAccount ?? { format: "xlsx" as const };
      return {
        ...base,
        actionSummary:
          plan.actionSummary.trim() || `Download vault export (${rawExp.format.toUpperCase()})`,
        exportAccount: rawExp,
      };
    }
    case "assign_video": {
      const rawVid = plan.assignVideo ?? { videoHint: "", beneficiaryHint: "" };
      return {
        ...base,
        actionSummary: plan.actionSummary.trim() || "Assign video legacy to beneficiary",
        assignVideo: rawVid,
      };
    }
    default:
      return base;
  }
}

/**
 * Copilot structured command planner (Phase 1–3 voice/action copilot).
 *
 * Proposes validated client-executable actions across wills, beneficiaries,
 * assets, documents, Dead Man's Switch, emergency access, advisor review,
 * exports, video assignments, notifications, and navigation without mutating
 * any records on the server.
 */
export async function planAssistantCommand(
  user: AppUser,
  body: CopilotCommandBody,
  correlationId: string,
  signal?: AbortSignal,
): Promise<CopilotCommandResult> {
  assertAccountActive(user);
  try {
    const { accountOverview, findings } = await loadAssistantOverviewAndFindings(user);

    const pageContext = describeCurrentPath(body.currentPath);
    const userAddress = buildUserAddressLine(user.name);
    const overview = [accountOverview, findings, pageContext].filter(Boolean).join("\n\n");
    const provider = getAIProvider();
    const result = await provider.generateStructured({
      system: [COPILOT_COMMAND_SYSTEM, userAddress, overview].filter(Boolean).join("\n\n"),
      messages: [
        ...body.history.map((turn) => ({ role: turn.role, content: turn.content })),
        { role: "user", content: body.message },
      ],
      schema: copilotCommandPlanSchema,
      schemaName: "copilot_command_plan",
      maxOutputTokens: 1_500,
      signal,
    });

    const sanitized = sanitizeCommandPlan(result.data, body.message);
    sanitized.reply = stripSecretsFromAiText(sanitized.reply);
    sanitized.actionSummary = stripSecretsFromAiText(sanitized.actionSummary);
    sanitized.missingFields = sanitized.missingFields.map(stripSecretsFromAiText);
    sanitized.quickChips = sanitized.quickChips.map(stripSecretsFromAiText);

    const { sessionId } = await auth().catch(() => ({ sessionId: null }));
    const sealed =
      sessionId && sanitized.kind !== "answer" && sanitized.kind !== "navigate"
        ? sealCopilotConfirmation({
            userId: user.id,
            sessionId,
            kind: sanitized.kind,
            params:
              sanitized.kind === "dms_control"
                ? { action: sanitized.dmsControl?.action ?? "pause" }
                : sanitized.kind === "will_action"
                  ? { action: sanitized.willAction?.action ?? "confirm" }
                  : sanitized.kind === "emergency_decision"
                    ? { decision: sanitized.emergencyDecision?.decision ?? "APPROVE" }
                    : sanitized.kind === "export_account"
                      ? { format: sanitized.exportAccount?.format ?? "xlsx" }
                      : {},
          })
        : null;

    await audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: "ai.assistant_command_planned",
      resourceType: "ai",
      outcome: "SUCCESS",
      metadata: {
        provider: result.provider,
        kind: sanitized.kind,
      },
      correlationId,
    });

    try {
      const tokenCount =
        result.usage.inputTokens === null && result.usage.outputTokens === null
          ? null
          : (result.usage.inputTokens ?? 0) + (result.usage.outputTokens ?? 0);
      await aiRepository.insertInteraction(createServiceClient(), {
        userId: user.id,
        sessionType: "ASSISTANT",
        provider: result.provider,
        model: result.model,
        promptVersion: PROMPT_VERSIONS.assistantCommand,
        inputSummary: `command · ${body.history.length} prior turns`,
        outputSummary: `planned:${sanitized.kind}`,
        tokenCount,
      });
    } catch (cause) {
      logger.error({ err: cause }, "failed to record AI copilot command interaction");
    }

    return {
      ...sanitized,
      provider: result.provider,
      model: result.model,
      ...(sealed
        ? { confirmationToken: sealed.token, confirmationExpiresAt: sealed.expiresAt }
        : {}),
    };
  } catch (error) {
    throw toAIApiError(error);
  }
}
