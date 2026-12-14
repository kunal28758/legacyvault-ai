import "server-only";

import { getAIProvider } from "@/lib/ai";
import {
  ASSISTANT_ATTACHMENT_RULES,
  ASSISTANT_SYSTEM,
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
import { describeForAssistant, loadLegacyIntelligence } from "@/lib/services/intelligence.service";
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

export async function streamAssistantReply(
  user: AppUser,
  body: AssistantMessageBody,
  correlationId: string,
  signal?: AbortSignal,
): Promise<{ stream: AIStream; onComplete: (usage: AIUsage) => Promise<void> }> {
  assertAccountActive(user);
  try {
    await chargeExtraAttachments(user, body.attachmentIds.length);

    const db = await createUserClient();
    const [accountOverview, findings] = await Promise.all([
      buildAccountOverview(db, user).catch((cause: unknown) => {
        // Answers are still useful without personalisation.
        logger.warn({ err: cause }, "assistant account overview unavailable");
        return "Account overview: unavailable right now.";
      }),
      loadLegacyIntelligence(user)
        .then(describeForAssistant)
        .catch((cause: unknown) => {
          logger.warn({ err: cause }, "assistant legacy intelligence unavailable");
          return "System-detected findings: unavailable right now.";
        }),
    ]);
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

    const provider = getAIProvider();
    const stream = await provider.stream({
      system: hasAttachments
        ? `${ASSISTANT_SYSTEM}\n${ASSISTANT_ATTACHMENT_RULES}\n\n${overview}`
        : `${ASSISTANT_SYSTEM}\n\n${overview}`,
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
  "/intelligence": "Open Legacy Intelligence",
  "/actions": "Open Action Centre",
  "/video-legacy": "Open Video Legacy",
  "/settings": "Open Settings",
};

function sanitizeCommandPlan(
  plan: CopilotCommandPlan,
  originalMessage: string,
): CopilotCommandPlan {
  if (plan.kind === "navigate") {
    const route = plan.navigateRoute ?? "/dashboard";
    return {
      ...plan,
      navigateRoute: route,
      navigateLabel: plan.navigateLabel.trim() || DEFAULT_ROUTE_LABELS[route] || "Open page",
      willDraft: null,
      beneficiary: null,
      asset: null,
    };
  }

  if (plan.kind === "generate_will_draft") {
    const baseWill = plan.willDraft ?? {
      input: originalMessage,
      instructions: "",
      jurisdiction: "",
    };
    return {
      ...plan,
      actionSummary: plan.actionSummary.trim() || "Generate AI will draft",
      willDraft: {
        input: baseWill.input.trim() || originalMessage,
        instructions: baseWill.instructions.trim(),
        jurisdiction: baseWill.jurisdiction.trim(),
      },
      beneficiary: null,
      asset: null,
    };
  }

  if (plan.kind === "create_beneficiary") {
    const rawBen = plan.beneficiary ?? {
      name: "",
      relationship: "Other",
      email: "",
      phone: "",
      notes: "",
    };
    return {
      ...plan,
      actionSummary:
        plan.actionSummary.trim() ||
        (rawBen.name ? `Add beneficiary ${rawBen.name}` : "Add beneficiary"),
      beneficiary: {
        ...rawBen,
        relationship: normalizeRelationship(rawBen.relationship),
        email: rawBen.email.trim().toLowerCase(),
      },
      willDraft: null,
      asset: null,
    };
  }

  if (plan.kind === "create_asset") {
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
      ...plan,
      actionSummary:
        plan.actionSummary.trim() ||
        (rawAsset.name ? `Add ${rawAsset.assetType} asset ${rawAsset.name}` : "Add vault asset"),
      asset: {
        ...rawAsset,
        category: normalizeAssetCategory(rawAsset.assetType, rawAsset.category),
        currency: normalizeCurrency(rawAsset.currency),
      },
      willDraft: null,
      beneficiary: null,
    };
  }

  if (plan.kind === "dms_check_in") {
    return {
      ...plan,
      actionSummary: plan.actionSummary.trim() || "Record Dead Man's Switch check-in",
      willDraft: null,
      beneficiary: null,
      asset: null,
    };
  }

  return {
    ...plan,
    willDraft: null,
    beneficiary: null,
    asset: null,
  };
}

/**
 * Copilot structured command planner (Phase 1 voice & action copilot).
 *
 * Proposes validated client-executable actions (`generate_will_draft`,
 * `create_beneficiary`, `create_asset`, `dms_check_in`, `navigate`) or a
 * plain conversational `answer`. Nothing mutates the database here — every
 * write is explicitly reviewed, editable, and confirmed by the user on the client.
 */
export async function planAssistantCommand(
  user: AppUser,
  body: CopilotCommandBody,
  correlationId: string,
  signal?: AbortSignal,
): Promise<CopilotCommandResult> {
  assertAccountActive(user);
  try {
    const db = await createUserClient();
    const [accountOverview, findings] = await Promise.all([
      buildAccountOverview(db, user).catch((cause: unknown) => {
        logger.warn({ err: cause }, "copilot command account overview unavailable");
        return "Account overview: unavailable right now.";
      }),
      loadLegacyIntelligence(user)
        .then(describeForAssistant)
        .catch((cause: unknown) => {
          logger.warn({ err: cause }, "copilot command legacy intelligence unavailable");
          return "System-detected findings: unavailable right now.";
        }),
    ]);

    const overview = `${accountOverview}\n\n${findings}`;
    const provider = getAIProvider();
    const result = await provider.generateStructured({
      system: `${COPILOT_COMMAND_SYSTEM}\n\n${overview}`,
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
    };
  } catch (error) {
    throw toAIApiError(error);
  }
}
