import "server-only";

import { ApiError } from "@/lib/api/errors";
import { audit } from "@/lib/audit/audit.service";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { assertAccountActive } from "@/lib/auth/require-user";
import { getEnvGroup } from "@/lib/config/env";
import { createServiceClient, createUserClient } from "@/lib/db/server";
import { PLAN_SECTION_TITLES } from "@/lib/legacy-plan/completeness";
import * as advisorRepository from "@/lib/repositories/advisor.repository";
import * as planRepository from "@/lib/repositories/legacy-plan.repository";
import {
  ACCESS_COOKIE_TTL_SECONDS,
  openAccessSession,
  sealAccessSession,
} from "@/lib/security/access-cookie";
import { hashAccessToken, mintAccessToken } from "@/lib/security/access-token";
import type {
  AdvisorComment,
  AdvisorPortalView,
  AdvisorReview,
  CreateAdvisorReviewResult,
} from "@/lib/types/advisor";
import { ACTIVE_PLAN_SECTION_KEYS } from "@/lib/types/legacy-plan";
import type {
  CreateAdvisorCommentBody,
  CreateAdvisorReviewBody,
} from "@/lib/validators/advisor.validators";

export const ADVISOR_COOKIE_NAME = "lv_advisor";
export const ADVISOR_COOKIE_PATH = "/api/v1/advisor/portal";

function advisorLinkFor(plaintext: string): string {
  const { APP_URL } = getEnvGroup("core");
  return `${APP_URL.replace(/\/$/, "")}/advisor#t=${plaintext}`;
}

function refused(): ApiError {
  return new ApiError(401, "UNAUTHENTICATED", "This advisor review link is no longer valid.");
}

function assertActiveReview(
  row: advisorRepository.AdvisorReviewRow | null,
): advisorRepository.AdvisorReviewRow {
  if (!row) throw refused();
  if (row.revoked_at) throw refused();
  if (Date.parse(row.expires_at) <= Date.now()) throw refused();
  return row;
}

export async function listReviews(user: AppUser): Promise<{ items: AdvisorReview[] }> {
  const db = await createUserClient();
  const [reviews, comments] = await Promise.all([
    advisorRepository.listReviews(db, user.id),
    advisorRepository.listCommentsForUser(db, user.id),
  ]);

  const byReview = new Map<string, AdvisorComment[]>();
  for (const comment of comments) {
    const list = byReview.get(comment.review_id) ?? [];
    list.push(advisorRepository.toAdvisorComment(comment));
    byReview.set(comment.review_id, list);
  }

  return {
    items: reviews.map((r) => advisorRepository.toAdvisorReview(r, byReview.get(r.id) ?? [])),
  };
}

export async function createReviewInvite(
  user: AppUser,
  body: CreateAdvisorReviewBody,
  correlationId: string,
): Promise<CreateAdvisorReviewResult> {
  assertAccountActive(user);
  const db = await createUserClient();

  let planId = body.legacyPlanId ?? null;
  if (planId) {
    const ownedPlan = await planRepository.findById(db, user.id, planId);
    if (!ownedPlan) throw ApiError.notFound();
  } else {
    const latest = await planRepository.findLatest(db, user.id);
    planId = latest?.id ?? null;
  }

  const minted = mintAccessToken();
  const expiresAt = new Date(Date.now() + body.expiresInDays * 86_400_000).toISOString();

  const row = await advisorRepository.createReview(db, {
    userId: user.id,
    legacyPlanId: planId,
    advisorName: body.advisorName,
    advisorEmail: body.advisorEmail.toLowerCase(),
    advisorRole: body.advisorRole,
    tokenHash: minted.hash,
    expiresAt,
  });

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: "advisor_review.created",
    resourceType: "advisor_review",
    resourceId: row.id,
    outcome: "SUCCESS",
    correlationId,
    metadata: { role: body.advisorRole, expiresAt },
  });

  return {
    review: advisorRepository.toAdvisorReview(row, []),
    shareUrl: advisorLinkFor(minted.plaintext),
  };
}

export async function revokeReviewInvite(
  user: AppUser,
  reviewId: string,
  correlationId: string,
): Promise<{ revoked: true }> {
  assertAccountActive(user);
  const db = await createUserClient();
  const ok = await advisorRepository.revokeReview(db, user.id, reviewId);
  if (!ok) throw ApiError.notFound();

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: "advisor_review.revoked",
    resourceType: "advisor_review",
    resourceId: reviewId,
    outcome: "SUCCESS",
    correlationId,
  });

  return { revoked: true };
}

export async function resolveComment(
  user: AppUser,
  commentId: string,
  resolved: boolean,
  correlationId: string,
): Promise<AdvisorComment> {
  assertAccountActive(user);
  const db = await createUserClient();
  const row = await advisorRepository.setCommentResolved(db, user.id, commentId, resolved);
  if (!row) throw ApiError.notFound();

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: resolved ? "advisor_comment.resolved" : "advisor_comment.reopened",
    resourceType: "advisor_comment",
    resourceId: commentId,
    outcome: "SUCCESS",
    correlationId,
  });

  return advisorRepository.toAdvisorComment(row);
}

/* ── Public Advisor Portal (cookie-backed) ────────────────────────────────── */

export async function exchangeAdvisorToken(
  tokenPlaintext: string,
  correlationId: string,
): Promise<{ cookieValue: string; maxAge: number }> {
  const serviceDb = createServiceClient();
  const row = assertActiveReview(
    await advisorRepository.findReviewByHash(serviceDb, hashAccessToken(tokenPlaintext)),
  );

  // Check owner is still active and not in deletion grace period.
  const { data: owner } = await serviceDb
    .from("users")
    .select("deleted_at, deletion_requested_at")
    .eq("id", row.user_id)
    .maybeSingle();
  if (!owner || owner.deleted_at || owner.deletion_requested_at) throw refused();

  await advisorRepository.touchLastViewed(serviceDb, row.id);
  const secondsLeft = Math.max(1, Math.floor((Date.parse(row.expires_at) - Date.now()) / 1000));
  const maxAge = Math.min(ACCESS_COOKIE_TTL_SECONDS, secondsLeft);
  const cookieValue = sealAccessSession(
    {
      tokenId: row.id,
      exp: Math.floor(Date.now() / 1000) + maxAge,
    },
    "advisor",
  );

  await audit.log({
    actorId: row.id,
    actorRole: "ADVISOR",
    action: "advisor_portal.opened",
    resourceType: "advisor_review",
    resourceId: row.id,
    outcome: "SUCCESS",
    correlationId,
  });

  return { cookieValue, maxAge };
}

async function requireActiveAdvisorFromCookie(cookieValue: string | undefined) {
  const session = openAccessSession(cookieValue, "advisor");
  if (!session) throw refused();

  const serviceDb = createServiceClient();
  const row = assertActiveReview(
    await advisorRepository.findReviewByIdService(serviceDb, session.tokenId),
  );
  const { data: owner } = await serviceDb
    .from("users")
    .select("name, email, deleted_at, deletion_requested_at")
    .eq("id", row.user_id)
    .maybeSingle();
  if (!owner || owner.deleted_at || owner.deletion_requested_at) throw refused();

  const ownerName = owner.name?.trim() || owner.email;
  return { serviceDb, review: row, ownerName };
}

export async function getAdvisorPortalView(
  cookieValue: string | undefined,
): Promise<AdvisorPortalView> {
  const { serviceDb, review, ownerName } = await requireActiveAdvisorFromCookie(cookieValue);

  const [plans, beneficiariesRes, docsRes, commentsRows] = await Promise.all([
    planRepository.list(serviceDb, review.user_id),
    serviceDb
      .from("beneficiaries")
      .select("name, relationship")
      .eq("user_id", review.user_id)
      .is("deleted_at", null)
      .order("name", { ascending: true })
      .limit(100),
    serviceDb
      .from("documents")
      .select("name")
      .eq("user_id", review.user_id)
      .is("deleted_at", null)
      .order("name", { ascending: true })
      .limit(100),
    advisorRepository.listCommentsForReview(serviceDb, review.id),
  ]);
  if (beneficiariesRes.error) throw beneficiariesRes.error;
  if (docsRes.error) throw docsRes.error;

  const targetPlan =
    (review.legacy_plan_id ? plans.find((p) => p.id === review.legacy_plan_id) : null) ??
    plans[0] ??
    null;

  return {
    review: {
      id: review.id,
      advisorName: review.advisor_name,
      advisorRole: review.advisor_role as AdvisorPortalView["review"]["advisorRole"],
      ownerName,
      expiresAt: review.expires_at,
    },
    plan: targetPlan
      ? {
          id: targetPlan.id,
          status: targetPlan.status,
          version: targetPlan.version,
          updatedAt: targetPlan.updatedAt,
          finalizedAt: targetPlan.finalizedAt,
          sections: ACTIVE_PLAN_SECTION_KEYS.map((key) => ({
            key,
            title: PLAN_SECTION_TITLES[key],
            data: (targetPlan.stepsData[key] ?? {}) as Record<string, unknown>,
          })),
        }
      : null,
    beneficiaries: (beneficiariesRes.data ?? []).map((b) => ({
      name: b.name,
      relationship: b.relationship,
    })),
    documentNames: (docsRes.data ?? []).map((d) => d.name),
    comments: commentsRows.map(advisorRepository.toAdvisorComment),
  };
}

export async function postAdvisorComment(
  cookieValue: string | undefined,
  body: CreateAdvisorCommentBody,
  correlationId: string,
): Promise<AdvisorComment> {
  const { serviceDb, review } = await requireActiveAdvisorFromCookie(cookieValue);
  const row = await advisorRepository.insertCommentService(serviceDb, {
    reviewId: review.id,
    userId: review.user_id,
    sectionKey: body.sectionKey,
    authorName: review.advisor_name,
    body: body.body,
  });

  await audit.log({
    actorId: review.id,
    actorRole: "ADVISOR",
    action: "advisor_comment.created",
    resourceType: "advisor_comment",
    resourceId: row.id,
    outcome: "SUCCESS",
    correlationId,
    metadata: { sectionKey: body.sectionKey },
  });

  return advisorRepository.toAdvisorComment(row);
}
