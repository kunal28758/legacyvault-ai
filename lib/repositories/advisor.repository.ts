import "server-only";

import type { TypedSupabaseClient } from "@/lib/db/server";
import type {
  AdvisorComment,
  AdvisorReview,
  AdvisorRole,
  AdvisorSectionKey,
} from "@/lib/types/advisor";
import type { Database } from "@/lib/types/database";

export type AdvisorReviewRow = Omit<
  Database["public"]["Tables"]["advisor_reviews"]["Row"],
  "token_hash"
>;
export type AdvisorCommentRow = Database["public"]["Tables"]["advisor_comments"]["Row"];

const REVIEW_PUBLIC_COLUMNS =
  "id, user_id, legacy_plan_id, advisor_name, advisor_email, advisor_role, expires_at, revoked_at, last_viewed_at, created_at, updated_at";

export function toAdvisorComment(row: AdvisorCommentRow): AdvisorComment {
  return {
    id: row.id,
    reviewId: row.review_id,
    sectionKey: row.section_key as AdvisorSectionKey,
    authorName: row.author_name,
    body: row.body,
    resolved: row.resolved,
    createdAt: row.created_at,
  };
}

export function toAdvisorReview(
  row: AdvisorReviewRow,
  comments: AdvisorComment[] = [],
): AdvisorReview {
  return {
    id: row.id,
    legacyPlanId: row.legacy_plan_id,
    advisorName: row.advisor_name,
    advisorEmail: row.advisor_email,
    advisorRole: row.advisor_role as AdvisorRole,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastViewedAt: row.last_viewed_at,
    createdAt: row.created_at,
    comments,
  };
}

export async function listReviews(
  db: TypedSupabaseClient,
  userId: string,
): Promise<AdvisorReviewRow[]> {
  const { data, error } = await db
    .from("advisor_reviews")
    .select(REVIEW_PUBLIC_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

export async function listCommentsForUser(
  db: TypedSupabaseClient,
  userId: string,
): Promise<AdvisorCommentRow[]> {
  const { data, error } = await db
    .from("advisor_comments")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function listCommentsForReview(
  serviceDb: TypedSupabaseClient,
  reviewId: string,
): Promise<AdvisorCommentRow[]> {
  const { data, error } = await serviceDb
    .from("advisor_comments")
    .select("*")
    .eq("review_id", reviewId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function createReview(
  db: TypedSupabaseClient,
  input: {
    userId: string;
    legacyPlanId: string | null;
    advisorName: string;
    advisorEmail: string;
    advisorRole: AdvisorRole;
    tokenHash: string;
    expiresAt: string;
  },
): Promise<AdvisorReviewRow> {
  const { data, error } = await db
    .from("advisor_reviews")
    .insert({
      user_id: input.userId,
      legacy_plan_id: input.legacyPlanId,
      advisor_name: input.advisorName,
      advisor_email: input.advisorEmail,
      advisor_role: input.advisorRole,
      token_hash: input.tokenHash,
      expires_at: input.expiresAt,
    })
    .select(REVIEW_PUBLIC_COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

export async function revokeReview(
  db: TypedSupabaseClient,
  userId: string,
  reviewId: string,
): Promise<boolean> {
  const { data, error } = await db
    .from("advisor_reviews")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", reviewId)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function setCommentResolved(
  db: TypedSupabaseClient,
  userId: string,
  commentId: string,
  resolved: boolean,
): Promise<AdvisorCommentRow | null> {
  const { data, error } = await db
    .from("advisor_comments")
    .update({ resolved })
    .eq("id", commentId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function findReviewByHash(
  serviceDb: TypedSupabaseClient,
  tokenHash: string,
): Promise<AdvisorReviewRow | null> {
  const { data, error } = await serviceDb
    .from("advisor_reviews")
    .select(REVIEW_PUBLIC_COLUMNS)
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function findReviewByIdService(
  serviceDb: TypedSupabaseClient,
  reviewId: string,
): Promise<AdvisorReviewRow | null> {
  const { data, error } = await serviceDb
    .from("advisor_reviews")
    .select(REVIEW_PUBLIC_COLUMNS)
    .eq("id", reviewId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function touchLastViewed(
  serviceDb: TypedSupabaseClient,
  reviewId: string,
): Promise<void> {
  await serviceDb
    .from("advisor_reviews")
    .update({ last_viewed_at: new Date().toISOString() })
    .eq("id", reviewId);
}

export async function insertCommentService(
  serviceDb: TypedSupabaseClient,
  input: {
    reviewId: string;
    userId: string;
    sectionKey: AdvisorSectionKey;
    authorName: string;
    body: string;
  },
): Promise<AdvisorCommentRow> {
  const { data, error } = await serviceDb
    .from("advisor_comments")
    .insert({
      review_id: input.reviewId,
      user_id: input.userId,
      section_key: input.sectionKey,
      author_name: input.authorName,
      body: input.body,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}
