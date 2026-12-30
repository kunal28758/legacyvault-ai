import "server-only";

import { clerkClient } from "@clerk/nextjs/server";

import { ApiError } from "@/lib/api/errors";
import { audit } from "@/lib/audit/audit.service";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { revokeUserClerkSessions } from "@/lib/auth/mfa";
import { assertAccountActive, isSuperAdmin } from "@/lib/auth/require-user";
import { createServiceClient } from "@/lib/db/server";
import { logger } from "@/lib/observability/logger";
import * as adminRepository from "@/lib/repositories/admin.repository";
import * as notificationRepository from "@/lib/repositories/notification.repository";
import * as jobRepository from "@/lib/repositories/job.repository";
import type {
  AdminAnalytics,
  AdminOperations,
  AdminUserDetail,
  AdminUserListResult,
  UserRole,
} from "@/lib/types/admin";
import type { ActivityListResult } from "@/lib/types/activity";

/**
 * Platform operations (FR-P001–P012).
 *
 * Two rules shape everything here. First, **an operator runs the platform, not
 * the vaults**: these functions return counts, states and timestamps, and there
 * is no path from any of them to plan content, asset values, document bytes, an
 * encrypted field or an access-link secret. Second, **every privileged action
 * is audited with the admin as the actor**, including the ones that ultimately
 * happen inside Clerk.
 *
 * The role guard itself is the route's `auth: "admin"`; these functions assume
 * it has run and re-check only the rules it cannot express.
 */
export async function listUsers(
  admin: AppUser,
  query: { q?: string; page: number; limit: number },
): Promise<AdminUserListResult> {
  const { rows, total } = await adminRepository.listUsers(createServiceClient(), {
    search: query.q,
    page: query.page,
    limit: query.limit,
  });
  // FR-P011: every admin action is in the trail, reads included — avoid
  // storing raw search terms that may carry user PII (email/name).
  await trail(admin, "admin.users_listed", "users", null, {
    hasSearch: Boolean(query.q),
    returned: rows.length,
  });
  return { items: rows, total, page: query.page, limit: query.limit };
}

export async function getUser(admin: AppUser, id: string): Promise<AdminUserDetail> {
  const db = createServiceClient();
  const user = await adminRepository.findUser(db, id);
  if (!user) throw ApiError.notFound();

  const [counts, deadManSwitch, activity] = await Promise.all([
    adminRepository.countsFor(db, id),
    adminRepository.switchFor(db, id),
    adminRepository.listAudit(db, { actorId: id, page: 1, limit: 20 }),
  ]);

  // Reading a support case is itself a privileged act and is recorded as one.
  // The subject is `resource_id`; no personal value is kept in the audit row.
  await trail(admin, "admin.user_viewed", "users", id, {});

  return {
    ...user,
    counts: {
      beneficiaries: counts.beneficiaries,
      assets: counts.assets,
      documents: counts.documents,
      videos: counts.videos,
      legacyPlans: counts.legacyPlans,
      accessTokensLive: counts.accessTokensLive,
    },
    deadManSwitch,
    recentActivity: activity.rows,
  };
}

export async function listAudit(
  admin: AppUser,
  query: { actorId?: string; action?: string; outcome?: string; page: number; limit: number },
): Promise<ActivityListResult> {
  const { rows, total } = await adminRepository.listAudit(createServiceClient(), query);
  await trail(admin, "admin.audit_viewed", "audit_log", null, {
    actorId: query.actorId ?? null,
    action: query.action ?? null,
    outcome: query.outcome ?? null,
  });
  return { items: rows, total, page: query.page, limit: query.limit };
}

export async function analytics(admin: AppUser, days: number): Promise<AdminAnalytics> {
  const result = await adminRepository.analytics(createServiceClient(), new Date(), days);
  await trail(admin, "admin.analytics_viewed", "users", null, { days });
  return result;
}

export async function operations(admin: AppUser): Promise<AdminOperations> {
  const result = await adminRepository.operations(createServiceClient());
  await trail(admin, "admin.operations_viewed", "job", null, {
    deadJobs: result.deadJobs.length,
    undeliveredTokens: result.undeliveredTokens.length,
  });
  return result;
}

/** One audit row per operator action, with the admin as the actor (FR-P011). */
async function trail(
  admin: AppUser,
  action: string,
  resourceType: string,
  resourceId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  await audit.log({
    actorId: admin.id,
    actorRole: admin.role,
    action,
    resourceType,
    resourceId,
    outcome: "SUCCESS",
    metadata,
  });
}

/**
 * Changes a role (FR-P004).
 *
 * `users.role` is the authorization source of truth and is refused to the
 * `authenticated` role by `protect_identity_columns`, so this is a service-role
 * write. An admin may not change their own role: losing the last operator to a
 * mis-click, or self-promoting, are both failure modes worth one extra rule.
 */
function assertActiveSuperAdmin(admin: AppUser): void {
  if (!isSuperAdmin(admin)) throw ApiError.forbidden();
  assertAccountActive(admin);
}

export async function setRole(
  admin: AppUser,
  id: string,
  role: UserRole,
  correlationId: string,
): Promise<AdminUserDetail> {
  assertActiveSuperAdmin(admin);
  if (id === admin.id) {
    throw new ApiError(422, "VALIDATION_ERROR", "You cannot change your own role.");
  }

  const db = createServiceClient();
  const subject = await adminRepository.findUser(db, id);
  if (!subject) throw ApiError.notFound();

  const { error } = await db.rpc("admin_set_user_role", {
    p_admin_id: admin.id,
    p_target_id: id,
    p_role: role,
    p_corr: correlationId,
  });
  if (error) {
    if (error.code === "LV409" && error.message.includes("LAST_SUPER_ADMIN")) {
      throw new ApiError(
        409,
        "CONFLICT",
        "This is the last Super Admin — promote someone else first.",
      );
    }
    if (error.code === "LV422" && error.message.includes("USER_NOT_ACTIVE")) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Cannot change the role of a deleted or pending-deletion account.",
      );
    }
    if (error.code === "LV422" && error.message.includes("SELF_ROLE_CHANGE")) {
      throw new ApiError(422, "VALIDATION_ERROR", "You cannot change your own role.");
    }
    throw error;
  }

  await notify(
    db,
    id,
    "admin.role_changed",
    "Your LegacyVault role changed",
    `An administrator changed your role to ${role === "SUPER_ADMIN" ? "Super Admin" : "User"}.`,
  );

  return getUser(admin, id);
}

/** Support operation: lift a Clerk lockout (FR-P007). */
export async function unlockUser(
  admin: AppUser,
  id: string,
  correlationId: string,
): Promise<{ unlocked: true }> {
  assertActiveSuperAdmin(admin);
  const db = createServiceClient();
  const subject = await adminRepository.findUser(db, id);
  if (!subject) throw ApiError.notFound();
  if (subject.deletedAt) {
    throw new ApiError(409, "CONFLICT", "Cannot unlock a deleted account.");
  }

  try {
    const clerk = await clerkClient();
    await clerk.users.unlockUser(subject.clerkUserId);
  } catch (cause) {
    logger.error({ err: cause, subjectId: id }, "admin unlock failed");
    await audit.log({
      actorId: admin.id,
      actorRole: admin.role,
      action: "admin.user_unlocked",
      resourceType: "users",
      resourceId: id,
      outcome: "FAILURE",
      metadata: { reason: "clerk_unavailable" },
      correlationId,
    });
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "The identity provider did not respond.");
  }

  await audit.log({
    actorId: admin.id,
    actorRole: admin.role,
    action: "admin.user_unlocked",
    resourceType: "users",
    resourceId: id,
    outcome: "SUCCESS",
    correlationId,
  });
  return { unlocked: true };
}

/**
 * Support operation: clear a user's second factors (FR-P007).
 *
 * This lowers someone's account security, so it is re-verified at the route,
 * audited here, and — importantly — the user is told it happened.
 */
export async function resetMfa(
  admin: AppUser,
  id: string,
  correlationId: string,
): Promise<{
  reset: true;
  recoveryHoldUntil: string | null;
  recoveryHoldStatus: "applied" | "not_needed" | "limit_reached" | "failed";
}> {
  assertActiveSuperAdmin(admin);
  const db = createServiceClient();
  const subject = await adminRepository.findUser(db, id);
  if (!subject) throw ApiError.notFound();
  if (subject.deletedAt) {
    throw new ApiError(409, "CONFLICT", "Cannot reset MFA on a deleted account.");
  }
  if (subject.role === "SUPER_ADMIN") {
    throw ApiError.forbidden("Resetting a Super Admin account's MFA is not permitted here.");
  }

  // Fail closed: revoke existing sessions BEFORE stripping MFA so a transient
  // provider error never leaves an old session alive without factor-2 protection.
  try {
    await revokeUserClerkSessions(subject.clerkUserId);
  } catch (sessionError) {
    logger.error(
      { err: sessionError, subjectId: id },
      "session revocation before MFA reset failed",
    );
    await audit.log({
      actorId: admin.id,
      actorRole: admin.role,
      action: "admin.mfa_reset",
      resourceType: "users",
      resourceId: id,
      outcome: "FAILURE",
      metadata: { reason: "session_revocation_failed" },
      correlationId,
    });
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Could not revoke active sessions; MFA was not changed.",
    );
  }

  try {
    const clerk = await clerkClient();
    await clerk.users.disableUserMFA(subject.clerkUserId);
  } catch (cause) {
    logger.error({ err: cause, subjectId: id }, "admin MFA reset failed");
    await audit.log({
      actorId: admin.id,
      actorRole: admin.role,
      action: "admin.mfa_reset",
      resourceType: "users",
      resourceId: id,
      outcome: "FAILURE",
      metadata: { reason: "clerk_unavailable" },
      correlationId,
    });
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "The identity provider did not respond.");
  }

  const { error } = await db.from("users").update({ mfa_enabled: false }).eq("id", id);
  // Clerk MFA is already disabled: log mirror failure and continue so the
  // recovery hold, audit log, and user warning email still execute.
  if (error) {
    logger.error({ err: error, subjectId: id }, "failed to clear mfa_enabled mirror after reset");
  }

  let holdUntil: string | null = null;
  let recoveryHoldStatus: "applied" | "not_needed" | "limit_reached" | "failed" = "not_needed";
  try {
    const { data, error: holdError } = await db.rpc("dms_apply_recovery_hold", {
      p_user_id: id,
      p_hours: 48,
      p_reason: "ADMIN_MFA_RESET",
      p_corr: correlationId,
    });
    if (holdError) {
      if (holdError.code === "LV409" && holdError.message.includes("RECOVERY_HOLD_LIMIT_REACHED")) {
        recoveryHoldStatus = "limit_reached";
        logger.error(
          { err: holdError, subjectId: id },
          "dms recovery hold limit reached during MFA reset",
        );
      } else {
        recoveryHoldStatus = "failed";
        logger.error(
          { err: holdError, subjectId: id },
          "dms recovery hold not applied after MFA reset",
        );
      }
    } else if (typeof data === "string") {
      holdUntil = data;
      recoveryHoldStatus = "applied";
    }
  } catch (holdException) {
    recoveryHoldStatus = "failed";
    logger.error({ err: holdException, subjectId: id }, "dms recovery hold RPC failed");
  }

  await audit.log({
    actorId: admin.id,
    actorRole: admin.role,
    action: "admin.mfa_reset",
    resourceType: "users",
    resourceId: id,
    outcome: "SUCCESS",
    metadata: {
      recoveryHoldStatus,
      ...(holdUntil ? { recoveryHoldUntil: holdUntil } : {}),
    },
    correlationId,
  });

  await notify(
    db,
    id,
    "security.mfa_reset",
    "Two-factor authentication was reset",
    holdUntil
      ? "An administrator reset two-factor authentication and signed out active sessions on your account. Any active Dead Man's Switch is temporarily held while you re-enroll an authenticator app. If you did not request this, contact support immediately."
      : recoveryHoldStatus === "limit_reached" || recoveryHoldStatus === "failed"
        ? "An administrator reset two-factor authentication and signed out active sessions on your account. An automatic safety hold could not be applied to your Dead Man's Switch — sign in and re-enroll an authenticator app immediately."
        : "An administrator reset two-factor authentication and signed out active sessions on your LegacyVault account. If you did not ask for this, contact support immediately and set it up again.",
  );

  return { reset: true, recoveryHoldUntil: holdUntil, recoveryHoldStatus };
}

/**
 * Recovery for a link that was minted but never delivered (ADR-014 § 6).
 *
 * This does not resend the old secret — it cannot, because the plaintext was
 * never stored. It queues another delivery run, which revokes the undelivered
 * token and mints exactly one replacement.
 */
export async function resendAccessToken(
  admin: AppUser,
  tokenId: string,
  correlationId: string,
): Promise<{ queued: boolean }> {
  assertActiveSuperAdmin(admin);
  const db = createServiceClient();
  const { data: token, error } = await db
    .from("access_tokens")
    .select(
      "id, grant_type, beneficiary_id, owner_user_id, dead_man_switch_id, emergency_request_id, revoked_at, delivered_at",
    )
    .eq("id", tokenId)
    .maybeSingle();
  if (error) throw error;
  if (!token) throw ApiError.notFound();
  if (token.grant_type === "DIRECT_SHARE") {
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Direct shares are resent by their owner, not by an operator.",
    );
  }
  if (token.revoked_at) {
    throw new ApiError(409, "CONFLICT", "Revoked access links cannot be resent.");
  }
  if (token.delivered_at) {
    throw new ApiError(409, "CONFLICT", "This access link was already delivered.");
  }

  const source =
    token.grant_type === "DMS_RELEASE"
      ? await releaseEventFor(db, token.dead_man_switch_id)
      : token.emergency_request_id;
  if (!source) throw ApiError.notFound("The grant behind this link no longer exists.");

  const { data: jobId, error: enqueueError } = await db.rpc("lv_enqueue_access_delivery", {
    p_grant: token.grant_type,
    p_source: source,
    p_beneficiary: token.beneficiary_id,
    p_payload:
      token.grant_type === "DMS_RELEASE"
        ? ({ switchId: token.dead_man_switch_id, releaseEventId: source } as never)
        : ({ requestId: token.emergency_request_id } as never),
    p_resend: true,
  });
  if (enqueueError) throw enqueueError;

  await audit.log({
    actorId: admin.id,
    actorRole: admin.role,
    action: "admin.access_token_resent",
    resourceType: "access_token",
    resourceId: tokenId,
    outcome: "SUCCESS",
    metadata: { grantType: token.grant_type, ownerUserId: token.owner_user_id, jobId },
    correlationId,
  });
  return { queued: jobId !== null };
}

/** The RELEASE event a DMS grant hangs off, which is its delivery source id. */
async function releaseEventFor(
  db: ReturnType<typeof createServiceClient>,
  switchId: string | null,
): Promise<string | null> {
  if (!switchId) return null;
  const { data, error } = await db
    .from("dead_man_switch_events")
    .select("id")
    .eq("dead_man_switch_id", switchId)
    .eq("event_type", "RELEASE")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/** Tells the affected user what an operator did to their account. */
async function notify(
  db: ReturnType<typeof createServiceClient>,
  userId: string,
  type: string,
  title: string,
  content: string,
): Promise<void> {
  try {
    const notificationId = await notificationRepository.insertSystem(db, {
      userId,
      type,
      title,
      content,
      channel: "BOTH",
      metadata: { source: "admin" },
    });
    await jobRepository.enqueue(
      db,
      "notification.deliver",
      { notificationId },
      `notification.deliver:${notificationId}`,
    );
  } catch (cause) {
    // The operation itself already succeeded and is audited; failing to tell
    // the user must not roll it back, but it must be visible.
    logger.error({ err: cause, userId, type }, "admin notification failed");
  }
}
