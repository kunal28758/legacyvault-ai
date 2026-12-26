import "server-only";

import { ApiError } from "@/lib/api/errors";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { createUserClient } from "@/lib/db/server";
import * as beneficiaryRepository from "@/lib/repositories/beneficiary.repository";
import * as dmsRepository from "@/lib/repositories/dms.repository";
import * as planRepository from "@/lib/repositories/legacy-plan.repository";
import type { BeneficiaryPreview, BeneficiaryPreviewMode } from "@/lib/types/beneficiary";
import type { AccessScope } from "@/lib/types/dms";
import type { PlanSectionKey } from "@/lib/types/legacy-plan";

const EMPTY_SCOPE: AccessScope = {
  documents: [],
  assets: [],
  videos: [],
  planSections: [],
};

function parseScope(value: unknown): AccessScope {
  const scope =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    documents: Array.isArray(scope.documents) ? (scope.documents as string[]) : [],
    assets: Array.isArray(scope.assets) ? (scope.assets as AccessScope["assets"]) : [],
    videos: Array.isArray(scope.videos) ? (scope.videos as string[]) : [],
    planSections: Array.isArray(scope.planSections) ? (scope.planSections as PlanSectionKey[]) : [],
  };
}

const VIDEO_CONDITION_FOR_MODE: Record<BeneficiaryPreviewMode, string[]> = {
  DIRECT_SHARE: ["IMMEDIATE"],
  DMS_RELEASE: ["IMMEDIATE", "DEAD_MAN_SWITCH"],
  EMERGENCY_ACCESS: ["IMMEDIATE", "EMERGENCY_ACCESS"],
};

const ASSET_TABLE = {
  FINANCIAL_ASSET: "financial_assets",
  PHYSICAL_ASSET: "physical_assets",
  DIGITAL_ASSET: "digital_assets",
} as const;

/**
 * Dry-run simulation of what a beneficiary would see in the public Access Portal
 * (`/access`) under Direct Share, Dead Man's Switch Release, or Emergency Access.
 *
 * Uses the caller's RLS-scoped client, mints NO token, sends NO email, and omits
 * all encrypted fields and owner-private metadata.
 */
export async function previewAsBeneficiary(
  user: AppUser,
  beneficiaryId: string,
  mode: BeneficiaryPreviewMode,
): Promise<BeneficiaryPreview> {
  const db = await createUserClient();
  const beneficiary = await beneficiaryRepository.findById(db, user.id, beneficiaryId);
  if (!beneficiary) throw ApiError.notFound();

  const reasons: string[] = [];
  let eligible = true;
  if (beneficiary.status === "INACTIVE") {
    eligible = false;
    reasons.push("This beneficiary is INACTIVE — all access links are blocked until reactivated.");
  }

  let scope: AccessScope = EMPTY_SCOPE;

  if (mode === "DIRECT_SHARE") {
    const { data: assignmentsData, error: assignmentsError } = await db
      .from("beneficiary_assignments")
      .select("resource_type, resource_id")
      .eq("user_id", user.id)
      .eq("beneficiary_id", beneficiaryId);
    if (assignmentsError) throw assignmentsError;

    const docIds = new Set<string>();
    const assets: AccessScope["assets"] = [];
    const videos: string[] = [];

    for (const row of assignmentsData ?? []) {
      if (row.resource_type === "DOCUMENT") docIds.add(row.resource_id);
      else if (row.resource_type === "VIDEO_MESSAGE") videos.push(row.resource_id);
      else if (
        row.resource_type === "FINANCIAL_ASSET" ||
        row.resource_type === "PHYSICAL_ASSET" ||
        row.resource_type === "DIGITAL_ASSET"
      ) {
        assets.push({ type: row.resource_type, id: row.resource_id });
      }
    }

    scope = {
      documents: [...docIds],
      assets,
      videos,
      planSections: [],
    };
  } else if (mode === "DMS_RELEASE") {
    const dms = await dmsRepository.findForUser(db, user.id);
    if (!dms) {
      eligible = false;
      reasons.push("Dead Man's Switch is not configured yet.");
    } else {
      const contacts = await dmsRepository.listContacts(db, user.id, dms.id);
      const isContact = contacts.some((c) => c.beneficiaryId === beneficiaryId);
      if (!isContact) {
        eligible = false;
        reasons.push("This person is not listed as a trusted contact on your Dead Man's Switch.");
      } else {
        scope = parseScope(dms.release_scope);
        if (dms.status === "INACTIVE" || dms.status === "PAUSED") {
          reasons.push(`Dead Man's Switch is currently ${dms.status.toLowerCase()}.`);
        }
      }
    }
  } else {
    const { data: eaConfig, error } = await db
      .from("emergency_access_configs")
      .select("status, access_scope, on_timeout, timeout_hours")
      .eq("user_id", user.id)
      .eq("beneficiary_id", beneficiaryId)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!eaConfig) {
      eligible = false;
      reasons.push("This person is not configured as an emergency contact.");
    } else if (eaConfig.status !== "ACTIVE") {
      eligible = false;
      reasons.push("This emergency contact is currently inactive.");
    } else {
      scope = parseScope(eaConfig.access_scope);
    }
  }

  const assetKinds = ["FINANCIAL_ASSET", "PHYSICAL_ASSET", "DIGITAL_ASSET"] as const;
  const allowedConditions = VIDEO_CONDITION_FOR_MODE[mode];

  const [documentsResult, assetResults, allVideosResult, plansResult] = await Promise.all([
    scope.documents.length
      ? db
          .from("documents")
          .select("id, name, mime_type, size_bytes")
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .in("id", scope.documents)
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      assetKinds.map(async (kind) => {
        const ids = scope.assets.filter((a) => a.type === kind).map((a) => a.id);
        if (ids.length === 0) return [];
        const { data, error: assetError } = await db
          .from(ASSET_TABLE[kind])
          .select("id, name, category")
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .in("id", ids);
        if (assetError) throw assetError;
        return (data ?? []).map((row) => ({
          id: row.id,
          type: kind,
          name: row.name,
          category: String(row.category),
        }));
      }),
    ),
    scope.videos.length
      ? db
          .from("video_messages")
          .select("id, title, delivery_condition, mime_type")
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .in("id", scope.videos)
      : Promise.resolve({ data: [], error: null }),
    scope.planSections.length > 0 ? planRepository.list(db, user.id) : Promise.resolve(null),
  ]);
  if (documentsResult.error) throw documentsResult.error;
  if (allVideosResult.error) throw allVideosResult.error;

  const documents = (documentsResult.data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
  }));
  const assets: BeneficiaryPreview["assets"] = assetResults.flat();
  const allVideos = allVideosResult.data ?? [];

  const visibleVideos = allVideos
    .filter((v) => allowedConditions.includes(v.delivery_condition))
    .map((v) => ({
      id: v.id,
      title: v.title,
      deliveryCondition: v.delivery_condition,
      mimeType: v.mime_type,
    }));
  const filteredVideoCount = allVideos.length - visibleVideos.length;
  if (filteredVideoCount > 0) {
    reasons.push(
      `${filteredVideoCount} video(s) are hidden in ${mode.replace("_", " ").toLowerCase()} mode due to their delivery condition.`,
    );
  }

  let planSections: { key: string; available: boolean }[] = [];
  if (scope.planSections.length > 0) {
    const finalizedPlan = (plansResult ?? []).find((p) => p.status === "FINALIZED") ?? null;
    const versions = finalizedPlan
      ? await planRepository.listVersions(db, user.id, finalizedPlan.id)
      : [];
    const latestVersion =
      finalizedPlan && versions[0]
        ? await planRepository.findVersion(db, user.id, finalizedPlan.id, versions[0].id)
        : null;
    const stepsData =
      latestVersion &&
      latestVersion.snapshotData &&
      typeof latestVersion.snapshotData === "object" &&
      "stepsData" in latestVersion.snapshotData
        ? (latestVersion.snapshotData.stepsData as Record<string, unknown>)
        : {};
    planSections = scope.planSections.map((key) => ({
      key,
      available: Boolean(latestVersion && stepsData[key]),
    }));
    if (!latestVersion) {
      reasons.push(
        "Plan sections are in scope, but no finalized Will version exists yet (recipients only see finalized versions).",
      );
    }
  }

  return {
    beneficiaryId: beneficiary.id,
    beneficiaryName: beneficiary.name,
    beneficiaryStatus: beneficiary.status,
    mode,
    eligible,
    reasons,
    documents,
    assets,
    videos: visibleVideos,
    filteredVideoCount,
    planSections,
  };
}
