import "server-only";

import type { TypedSupabaseClient } from "@/lib/db/server";
import type { Database, Json } from "@/lib/types/database";

export type WillDraftRow = Database["public"]["Tables"]["ai_drafts"]["Row"];

export async function listWillDrafts(
  db: TypedSupabaseClient,
  userId: string,
): Promise<WillDraftRow[]> {
  const { data, error } = await db
    .from("ai_drafts")
    .select("*")
    .eq("user_id", userId)
    .eq("kind", "WILL_DRAFT")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

export async function findWillDraftById(
  db: TypedSupabaseClient,
  userId: string,
  draftId: string,
): Promise<WillDraftRow | null> {
  const { data, error } = await db
    .from("ai_drafts")
    .select("*")
    .eq("id", draftId)
    .eq("user_id", userId)
    .eq("kind", "WILL_DRAFT")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createWillDraft(
  serviceDb: TypedSupabaseClient,
  userId: string,
  legacyPlanId: string | null,
): Promise<WillDraftRow> {
  const { data, error } = await serviceDb
    .from("ai_drafts")
    .insert({
      user_id: userId,
      kind: "WILL_DRAFT",
      legacy_plan_id: legacyPlanId,
      status: "PENDING_CONFIRMATION",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function setDraftPendingConfirmation(
  serviceDb: TypedSupabaseClient,
  draftId: string,
  overallConfidence: number,
): Promise<void> {
  const { error } = await serviceDb
    .from("ai_drafts")
    .update({ status: "PENDING_CONFIRMATION", overall_confidence: overallConfidence })
    .eq("id", draftId);
  if (error) throw error;
}

export async function addUserWillVersion(
  db: TypedSupabaseClient,
  draftId: string,
  encryptedContent: Json,
  correlationId: string,
): Promise<string> {
  const { data, error } = await db.rpc("update_ai_draft", {
    p_draft_id: draftId,
    p_content_encrypted: encryptedContent,
    p_corr: correlationId,
  });
  if (error) throw error;
  return data;
}

export async function confirmWillDraft(
  serviceDb: TypedSupabaseClient,
  userId: string,
  draftId: string,
  versionId: string,
  correlationId: string,
): Promise<void> {
  const { error } = await serviceDb.rpc("confirm_ai_draft_as_user", {
    p_user_id: userId,
    p_draft_id: draftId,
    p_version_id: versionId,
    p_corr: correlationId,
  });
  if (error) throw error;
}
