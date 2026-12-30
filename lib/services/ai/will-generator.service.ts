import "server-only";

import { getAIProvider } from "@/lib/ai";
import {
  PROMPT_VERSIONS,
  WILL_GENERATOR_SYSTEM,
  willGeneratorInstructions,
} from "@/lib/ai/prompts";
import { ApiError } from "@/lib/api/errors";
import { audit } from "@/lib/audit/audit.service";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { assertAccountActive } from "@/lib/auth/require-user";
import { createServiceClient, createUserClient, type TypedSupabaseClient } from "@/lib/db/server";
import { logger } from "@/lib/observability/logger";
import * as aiRepository from "@/lib/repositories/ai.repository";
import * as assetRepository from "@/lib/repositories/asset.repository";
import * as beneficiaryRepository from "@/lib/repositories/beneficiary.repository";
import * as documentRepository from "@/lib/repositories/document.repository";
import * as planRepository from "@/lib/repositories/legacy-plan.repository";
import * as willDraftRepository from "@/lib/repositories/will-draft.repository";
import { decrypt, encrypt, isEncryptionEnvelope } from "@/lib/security/encryption";
import { renderWillDocumentPdf } from "@/lib/services/legacy-plan-pdf";
import type { AIProviderName } from "@/lib/types/ai";
import type { Json } from "@/lib/types/database";
import type {
  WillDraftContent,
  WillDraftDetail,
  WillDraftSummary,
  WillDraftVersion,
} from "@/lib/types/will-generator";
import {
  willDraftOutputSchema,
  type ConfirmWillDraftBody,
  type CreateWillDraftBody,
  type RegenerateWillDraftBody,
  type UpdateWillDraftBody,
  type WillDraftOutput,
} from "@/lib/validators/will-generator.validators";

import { toAIApiError } from "./errors";

const WILL_DISCLAIMER =
  "AI-generated informational draft — not legal advice. LegacyVault AI does not verify legal enforceability. Review every section carefully, confirm before relying on it, and consult a qualified attorney in your jurisdiction.";

interface PlanningContext {
  planId: string | null;
  beneficiaryNames: string[];
  unassignedAssetCount: number;
  summaryText: string;
}

function decryptDraftContent(version: aiRepository.DraftVersionRow): WillDraftContent | null {
  if (!isEncryptionEnvelope(version.content)) return null;
  try {
    return JSON.parse(decrypt(version.content)) as WillDraftContent;
  } catch (cause) {
    logger.error({ err: cause, versionId: version.id }, "failed to decrypt AI will draft version");
    return null;
  }
}

function toVersionView(row: aiRepository.DraftVersionRow): WillDraftVersion | null {
  const content = decryptDraftContent(row);
  if (!content) return null;
  return {
    id: row.id,
    draftId: row.draft_id,
    versionNumber: row.version_number,
    createdBy: row.created_by === "USER" ? "USER" : "AI",
    content,
    provider: (row.provider as AIProviderName | null) ?? null,
    model: row.model ?? null,
    promptVersion: row.prompt_version ?? null,
    createdAt: row.created_at,
  };
}

function confidenceScore(output: WillDraftOutput): number {
  const weights = { high: 1, medium: 0.65, low: 0.35 } as const;
  if (output.sections.length === 0) return 0.5;
  const total = output.sections.reduce((acc, s) => acc + weights[s.confidence], 0);
  return Number((total / output.sections.length).toFixed(2));
}

async function gatherPlanningContext(
  db: TypedSupabaseClient,
  user: AppUser,
): Promise<PlanningContext> {
  const [draftPlan, latestPlan, beneficiaries, financial, physical, digital, docs, assignments] =
    await Promise.all([
      planRepository.findDraft(db, user.id),
      planRepository.findLatest(db, user.id),
      beneficiaryRepository.list(db, user.id, { page: 1, limit: 100 }),
      assetRepository.list(db, user.id, "FINANCIAL_ASSET", { page: 1, limit: 100 }),
      assetRepository.list(db, user.id, "PHYSICAL_ASSET", { page: 1, limit: 100 }),
      assetRepository.list(db, user.id, "DIGITAL_ASSET", { page: 1, limit: 100 }),
      documentRepository.list(db, user.id, { page: 1, limit: 100 }),
      db.from("beneficiary_assignments").select("resource_id").eq("user_id", user.id),
    ]);
  if (assignments.error) throw assignments.error;

  const plan = draftPlan ?? latestPlan;
  const assignedIds = new Set((assignments.data ?? []).map((r) => r.resource_id));
  const allAssets = [...financial.rows, ...physical.rows, ...digital.rows];
  const unassignedAssetCount = allAssets.filter((a) => !assignedIds.has(a.id)).length;

  // Exclude encrypted identifiers — share only labels, relationships, and wishes.
  const steps = plan?.stepsData ?? {};
  const personal = (steps["personal-details"] ?? {}) as Record<string, unknown>;
  const family = (steps["family-information"] ?? {}) as Record<string, unknown>;
  const wishes = (steps["special-wishes"] ?? {}) as Record<string, unknown>;

  const lines = [
    "Owner legacy plan context (no encrypted secrets included):",
    `- Personal details: legalName=${String(personal.legalName ?? "unspecified")}, city=${String(personal.city ?? "")}, country=${String(personal.country ?? "")}`,
    `- Family: maritalStatus=${String(family.maritalStatus ?? "unspecified")}, spouse=${String(family.spouseName ?? "none")}, dependents=${String(family.dependents ?? "none")}`,
    `- Beneficiaries (${beneficiaries.rows.length}): ${
      beneficiaries.rows.length > 0
        ? beneficiaries.rows
            .map((b) => `${b.name} (${b.relationship || "relationship unspecified"}, ${b.status})`)
            .join("; ")
        : "none recorded"
    }`,
    `- Assets (${allAssets.length} total, ${unassignedAssetCount} without beneficiary assignment): ${
      allAssets.length > 0
        ? allAssets
            .slice(0, 40)
            .map((a) => `${a.name} [${a.kind.replace("_ASSET", "")}/${a.category}]`)
            .join("; ")
        : "none recorded"
    }`,
    `- Documents in vault (${docs.rows.length}): ${
      docs.rows.length > 0
        ? docs.rows
            .slice(0, 30)
            .map((d) => d.name)
            .join(", ")
        : "none"
    }`,
    `- Existing special wishes: instructions=${String(wishes.instructions ?? "none")}; funeral=${String(wishes.funeralWishes ?? "none")}; messages=${String(wishes.messages ?? "none")}`,
  ];

  return {
    planId: plan?.id ?? null,
    beneficiaryNames: beneficiaries.rows.map((b) => b.name),
    unassignedAssetCount,
    summaryText: lines.join("\n"),
  };
}

/** Deterministic FR-M009 consistency checks layered on top of model output. */
function applyDeterministicConsistency(
  output: WillDraftOutput,
  context: PlanningContext,
): WillDraftOutput {
  const checks = [...output.consistencyChecks];
  if (context.beneficiaryNames.length === 0) {
    checks.push({
      status: "warning",
      message: "No beneficiaries are recorded in your vault yet; add them before finalizing.",
    });
  } else {
    const fullBody =
      `${output.preamble}\n${output.sections.map((s) => s.body).join("\n")}`.toLowerCase();
    const unmentioned = context.beneficiaryNames.filter(
      (name) => !fullBody.includes(name.toLowerCase()),
    );
    if (unmentioned.length > 0) {
      checks.push({
        status: "warning",
        message: `Beneficiaries not mentioned in this draft: ${unmentioned.join(", ")}. Confirm whether this is intentional.`,
      });
    } else {
      checks.push({
        status: "ok",
        message: "All recorded beneficiaries appear in the draft.",
      });
    }
  }

  if (context.unassignedAssetCount > 0) {
    checks.push({
      status: "warning",
      message: `${context.unassignedAssetCount} vault asset(s) currently have no beneficiary assignment.`,
    });
  }

  return {
    ...output,
    consistencyChecks: checks.slice(0, 12),
  };
}

async function generateStructuredDraft(
  user: AppUser,
  context: PlanningContext,
  input: { userInput?: string; instructions?: string; jurisdiction?: string },
  signal?: AbortSignal,
) {
  let provider;
  try {
    provider = getAIProvider();
  } catch (cause) {
    throw toAIApiError(cause);
  }

  const defuseTags = (value: string) => value.replace(/</g, "‹").replace(/>/g, "›");
  const promptParts = [
    `<vault_context>\n${defuseTags(context.summaryText)}\n</vault_context>`,
    input.userInput?.trim()
      ? `\n<user_notes>\n${defuseTags(input.userInput.trim())}\n</user_notes>`
      : "",
    `\nTask:\n${willGeneratorInstructions({
      jurisdiction: input.jurisdiction,
      instructions: input.instructions,
    })}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const result = await provider.generateStructured({
      system: WILL_GENERATOR_SYSTEM,
      messages: [{ role: "user", content: promptParts }],
      schema: willDraftOutputSchema,
      schemaName: "will_draft",
      maxOutputTokens: 2_800,
      containsDocuments: true,
      signal,
    });
    const checked = applyDeterministicConsistency(result.data, context);
    const content: WillDraftContent = {
      ...checked,
      jurisdiction: input.jurisdiction?.trim() || null,
      disclaimer: WILL_DISCLAIMER,
    };
    return {
      content,
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      confidence: confidenceScore(checked),
    };
  } catch (cause) {
    logger.warn({ err: cause, userId: user.id }, "AI will generator call failed");
    throw toAIApiError(cause);
  }
}

async function buildDetail(
  db: TypedSupabaseClient,
  row: willDraftRepository.WillDraftRow,
): Promise<WillDraftDetail> {
  const versionRows = await aiRepository.listVersions(db, row.id, 30);
  const versions = versionRows.map(toVersionView).filter((v): v is WillDraftVersion => v !== null);
  const currentVersion =
    versions.find((v) => v.id === row.current_version_id) ?? versions[0] ?? null;
  return {
    id: row.id,
    legacyPlanId: row.legacy_plan_id,
    status: row.status,
    currentVersionId: row.current_version_id,
    confirmedVersionId: row.confirmed_version_id,
    confirmedAt: row.confirmed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    title: currentVersion?.content.title ?? "AI Will Draft",
    versionCount: versions.length,
    currentVersion,
    versions,
  };
}

export async function listDrafts(user: AppUser): Promise<{ items: WillDraftSummary[] }> {
  const db = await createUserClient();
  const rows = await willDraftRepository.listWillDrafts(db, user.id);
  if (rows.length === 0) return { items: [] };

  const draftIds = rows.map((row) => row.id);
  const currentVersionIds = rows
    .map((row) => row.current_version_id)
    .filter((id): id is string => Boolean(id));

  const [currentRes, countsRes] = await Promise.all([
    currentVersionIds.length > 0
      ? db.from("ai_draft_versions").select("*").in("id", currentVersionIds)
      : Promise.resolve({ data: [] as aiRepository.DraftVersionRow[], error: null }),
    db.from("ai_draft_versions").select("draft_id").in("draft_id", draftIds),
  ]);
  if (currentRes.error) throw currentRes.error;
  if (countsRes.error) throw countsRes.error;

  const titleByVersionId = new Map<string, string>();
  for (const versionRow of (currentRes.data ?? []) as aiRepository.DraftVersionRow[]) {
    const view = toVersionView(versionRow);
    if (view) titleByVersionId.set(versionRow.id, view.content.title);
  }
  const versionCounts = new Map<string, number>();
  for (const item of countsRes.data ?? []) {
    versionCounts.set(item.draft_id, (versionCounts.get(item.draft_id) ?? 0) + 1);
  }

  return {
    items: rows.map((row) => ({
      id: row.id,
      legacyPlanId: row.legacy_plan_id,
      status: row.status,
      currentVersionId: row.current_version_id,
      confirmedVersionId: row.confirmed_version_id,
      confirmedAt: row.confirmed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      title:
        (row.current_version_id && titleByVersionId.get(row.current_version_id)) || "AI Will Draft",
      versionCount: versionCounts.get(row.id) ?? 0,
    })),
  };
}

export async function getDraft(user: AppUser, draftId: string): Promise<WillDraftDetail> {
  const db = await createUserClient();
  const row = await willDraftRepository.findWillDraftById(db, user.id, draftId);
  if (!row) throw ApiError.notFound();
  return buildDetail(db, row);
}

export async function listVersions(
  user: AppUser,
  draftId: string,
): Promise<{ items: WillDraftVersion[] }> {
  const detail = await getDraft(user, draftId);
  return { items: detail.versions };
}

export async function generateDraft(
  user: AppUser,
  body: CreateWillDraftBody,
  correlationId: string,
  signal?: AbortSignal,
): Promise<WillDraftDetail> {
  assertAccountActive(user);
  const db = await createUserClient();
  const context = await gatherPlanningContext(db, user);
  const generated = await generateStructuredDraft(
    user,
    context,
    {
      userInput: body.input,
      instructions: body.instructions,
      jurisdiction: body.jurisdiction,
    },
    signal,
  );

  const serviceDb = createServiceClient();
  const draft = await willDraftRepository.createWillDraft(serviceDb, user.id, context.planId);
  const interactionId = await aiRepository
    .insertInteraction(serviceDb, {
      userId: user.id,
      sessionType: "WILL_GENERATOR",
      provider: generated.provider,
      model: generated.model,
      promptVersion: PROMPT_VERSIONS.willGenerator,
      draftId: draft.id,
      inputSummary: "will-generator:create",
      outputSummary: `${generated.content.sections.length} sections`,
      tokenCount:
        generated.usage.inputTokens === null && generated.usage.outputTokens === null
          ? null
          : (generated.usage.inputTokens ?? 0) + (generated.usage.outputTokens ?? 0),
    })
    .catch(() => null);

  await aiRepository.appendVersion(serviceDb, {
    draftId: draft.id,
    content: encrypt(JSON.stringify(generated.content)) as unknown as Json,
    provider: generated.provider,
    model: generated.model,
    promptVersion: PROMPT_VERSIONS.willGenerator,
    interactionId,
    sectionConfidence: Object.fromEntries(
      generated.content.sections.map((s) => [s.id, s.confidence]),
    ) as unknown as Json,
  });
  await willDraftRepository.setDraftPendingConfirmation(serviceDb, draft.id, generated.confidence);

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: "ai_draft.generated",
    resourceType: "ai_draft",
    resourceId: draft.id,
    outcome: "SUCCESS",
    correlationId,
    metadata: { kind: "WILL_DRAFT", sections: generated.content.sections.length },
  });

  return getDraft(user, draft.id);
}

export async function editDraft(
  user: AppUser,
  draftId: string,
  body: UpdateWillDraftBody,
  correlationId: string,
): Promise<WillDraftDetail> {
  assertAccountActive(user);
  const db = await createUserClient();
  const current = await getDraft(user, draftId);
  if (!current.currentVersion) throw ApiError.notFound();
  if (!["DRAFT", "PENDING_CONFIRMATION"].includes(current.status)) {
    throw ApiError.conflict(
      "CONFLICT",
      "Confirmed or superseded drafts are locked. Generate a new draft to make changes.",
    );
  }

  const nextContent: WillDraftContent = {
    ...current.currentVersion.content,
    title: body.title,
    preamble: body.preamble,
    sections: body.sections.map((s) => ({
      id: s.id,
      heading: s.heading,
      body: s.body,
      confidence: s.confidence ?? "medium",
      notes: s.notes ?? "",
    })),
  };

  await willDraftRepository.addUserWillVersion(
    db,
    draftId,
    encrypt(JSON.stringify(nextContent)) as unknown as Json,
    correlationId,
  );

  return getDraft(user, draftId);
}

export async function regenerateDraft(
  user: AppUser,
  draftId: string,
  body: RegenerateWillDraftBody,
  correlationId: string,
  signal?: AbortSignal,
): Promise<WillDraftDetail> {
  assertAccountActive(user);
  const db = await createUserClient();
  const existing = await getDraft(user, draftId);
  if (!["DRAFT", "PENDING_CONFIRMATION"].includes(existing.status)) {
    throw ApiError.conflict("CONFLICT", "Confirmed drafts are locked. Start a new draft instead.");
  }

  const context = await gatherPlanningContext(db, user);
  const priorSummary = existing.currentVersion
    ? `Previous draft sections:\n${existing.currentVersion.content.sections
        .map((s) => `- ${s.heading}: ${s.body.slice(0, 400)}`)
        .join("\n")}`
    : undefined;

  const generated = await generateStructuredDraft(
    user,
    context,
    {
      userInput: priorSummary,
      instructions: body.instructions,
      jurisdiction: body.jurisdiction ?? existing.currentVersion?.content.jurisdiction ?? undefined,
    },
    signal,
  );

  const serviceDb = createServiceClient();
  const interactionId = await aiRepository
    .insertInteraction(serviceDb, {
      userId: user.id,
      sessionType: "WILL_GENERATOR",
      provider: generated.provider,
      model: generated.model,
      promptVersion: PROMPT_VERSIONS.willGenerator,
      draftId,
      inputSummary: "will-generator:regenerate",
      outputSummary: `${generated.content.sections.length} sections`,
    })
    .catch(() => null);

  await aiRepository.appendVersion(serviceDb, {
    draftId,
    content: encrypt(JSON.stringify(generated.content)) as unknown as Json,
    provider: generated.provider,
    model: generated.model,
    promptVersion: PROMPT_VERSIONS.willGenerator,
    interactionId,
    sectionConfidence: Object.fromEntries(
      generated.content.sections.map((s) => [s.id, s.confidence]),
    ) as unknown as Json,
  });
  await willDraftRepository.setDraftPendingConfirmation(serviceDb, draftId, generated.confidence);

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: "ai_draft.regenerated",
    resourceType: "ai_draft",
    resourceId: draftId,
    outcome: "SUCCESS",
    correlationId,
    metadata: { sections: generated.content.sections.length },
  });

  return getDraft(user, draftId);
}

export async function confirmDraft(
  user: AppUser,
  draftId: string,
  body: ConfirmWillDraftBody,
  correlationId: string,
): Promise<WillDraftDetail> {
  assertAccountActive(user);
  const serviceDb = createServiceClient();
  await willDraftRepository.confirmWillDraft(
    serviceDb,
    user.id,
    draftId,
    body.versionId,
    correlationId,
  );
  return getDraft(user, draftId);
}

export async function exportDraftPdf(
  user: AppUser,
  draftId: string,
  correlationId: string,
): Promise<{ bytes: Buffer; filename: string }> {
  const detail = await getDraft(user, draftId);
  const version =
    (detail.confirmedVersionId
      ? detail.versions.find((v) => v.id === detail.confirmedVersionId)
      : null) ?? detail.currentVersion;
  if (!version) throw ApiError.notFound();

  const content = version.content;
  const bytes = await renderWillDocumentPdf({
    title: content.title,
    subtitle: `AI Will Studio · Version ${version.versionNumber} (${version.createdBy === "USER" ? "Owner edited" : "AI generated"})`,
    statusLabel: detail.status === "CONFIRMED" ? "Owner Confirmed" : "Unconfirmed Draft",
    generatedAt: new Date().toISOString().slice(0, 10),
    disclaimer: content.disclaimer || WILL_DISCLAIMER,
    sections: [
      {
        heading: "Preamble & Jurisdiction Note",
        entries: content.jurisdiction
          ? [{ label: "Jurisdiction", value: content.jurisdiction }]
          : [],
        paragraphs: [content.preamble, content.jurisdictionNote].filter(Boolean),
      },
      ...content.sections.map((section) => ({
        heading: section.heading,
        badge: `Confidence: ${section.confidence}`,
        entries: section.notes ? [{ label: "Note", value: section.notes }] : [],
        paragraphs: [section.body],
      })),
    ],
    includeWitnessBlock: true,
  });

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: "ai_draft.exported_pdf",
    resourceType: "ai_draft",
    resourceId: draftId,
    outcome: "SUCCESS",
    correlationId,
    metadata: { versionId: version.id, versionNumber: version.versionNumber },
  });

  return {
    bytes,
    filename: `legacyvault-ai-will-v${version.versionNumber}.pdf`,
  };
}
