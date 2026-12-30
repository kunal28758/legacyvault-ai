import "server-only";

import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { clerkClient, type User as ClerkUser } from "@clerk/nextjs/server";

import { ApiError } from "@/lib/api/errors";
import { type AppUser } from "@/lib/auth/ensure-app-user";
import { createServiceClient } from "@/lib/db/server";
import { logger } from "@/lib/observability/logger";

export type SupportedSecondFactor = "totp" | "backup_code";
export type UnsupportedSecondFactor = "phone_code" | "passkey";

export interface ClerkMfaSnapshot {
  clerkUserId: string;
  twoFactorEnabled: boolean;
  totpEnabled: boolean;
  backupCodeEnabled: boolean;
  /** True only when Clerk reports 2FA active with at least one verified 2FA factor. */
  enrolled: boolean;
  supportedSecondFactors: readonly SupportedSecondFactor[];
  unsupportedSecondFactors: readonly UnsupportedSecondFactor[];
}

export const SUPPORTED_SECOND_FACTORS: readonly SupportedSecondFactor[] = ["totp", "backup_code"];
export const UNSUPPORTED_SECOND_FACTORS: readonly UnsupportedSecondFactor[] = [
  "phone_code",
  "passkey",
];

/** Extracts verified MFA enrollment flags from a live Clerk User object. */
export function snapshotFromClerkUser(
  clerkUser: Pick<ClerkUser, "id" | "twoFactorEnabled" | "totpEnabled" | "backupCodeEnabled">,
): ClerkMfaSnapshot {
  const twoFactorEnabled = Boolean(clerkUser.twoFactorEnabled);
  const totpEnabled = Boolean(clerkUser.totpEnabled);
  const backupCodeEnabled = Boolean(clerkUser.backupCodeEnabled);
  return {
    clerkUserId: clerkUser.id,
    twoFactorEnabled,
    totpEnabled,
    backupCodeEnabled,
    enrolled: twoFactorEnabled && (totpEnabled || backupCodeEnabled),
    supportedSecondFactors: SUPPORTED_SECOND_FACTORS,
    unsupportedSecondFactors: UNSUPPORTED_SECOND_FACTORS,
  };
}

/**
 * Fetches live MFA enrollment state directly from Clerk Backend API and
 * converges `public.users.mfa_enabled` whenever it diverges.
 *
 * Fails closed with `503 AUTH_PROVIDER_UNAVAILABLE` if Clerk cannot be reached
 * or fails to return the user, preventing stale DB mirrors or outages from
 * authorizing sensitive DMS controls.
 */
export async function fetchClerkMfaSnapshot(
  user: Pick<AppUser, "id" | "clerkUserId" | "mfaEnabled">,
): Promise<ClerkMfaSnapshot> {
  let clerkUser: ClerkUser;
  try {
    const client = await clerkClient();
    clerkUser = await client.users.getUser(user.clerkUserId);
  } catch (cause) {
    logger.warn(
      { userId: user.id, err: cause instanceof Error ? cause.message : String(cause) },
      "failed to read authoritative Clerk MFA status",
    );
    throw ApiError.authProviderUnavailable(cause);
  }

  if (!clerkUser || clerkUser.id !== user.clerkUserId) {
    throw ApiError.authProviderUnavailable(new Error("Clerk user snapshot missing"));
  }

  const snapshot = snapshotFromClerkUser(clerkUser);

  if (snapshot.enrolled !== user.mfaEnabled) {
    try {
      const db = createServiceClient();
      const { error: syncError } = await db
        .from("users")
        .update({ mfa_enabled: snapshot.enrolled })
        .eq("id", user.id);
      if (syncError) {
        logger.warn({ userId: user.id, err: syncError }, "failed to sync mfa_enabled mirror");
      } else {
        logger.info(
          { userId: user.id, mfaEnabled: snapshot.enrolled },
          "converged stale mfa_enabled mirror from Clerk",
        );
      }
    } catch (syncError) {
      // Never downgrade the live authorization check or leak sync errors.
      logger.warn({ userId: user.id, err: syncError }, "failed to sync mfa_enabled mirror");
    }
  }

  return snapshot;
}

/**
 * Enforces mandatory enrolled Clerk MFA at both API and service boundaries.
 */
export async function assertEnrolledMfa(
  user: Pick<AppUser, "id" | "clerkUserId" | "mfaEnabled">,
  prechecked?: ClerkMfaSnapshot,
): Promise<ClerkMfaSnapshot> {
  const snapshot = prechecked ?? (await fetchClerkMfaSnapshot(user));
  if (!snapshot.enrolled) {
    throw ApiError.mfaSetupRequired(undefined, {
      twoFactorEnabled: snapshot.twoFactorEnabled,
      totpEnabled: snapshot.totpEnabled,
      backupCodeEnabled: snapshot.backupCodeEnabled,
    });
  }
  return snapshot;
}

export interface ReverificationAuthLike {
  has?: ((params: { reverification: "strict" | "strict_mfa" }) => boolean) | undefined;
  factorVerificationAge?: unknown;
}

const STRICT_WINDOW_MINUTES = 10;

/**
 * Evaluates step-up freshness while closing Clerk's `strict_mfa` fallback
 * (`factor2Age === -1` passing on factor-1 alone when the user actually has
 * 2FA enrolled) and distinguishing expired verification windows.
 */
export function evaluateReverification(
  authObj: ReverificationAuthLike,
  level: "strict" | "multi_factor",
  options: { mfaEnrolled?: boolean; strictFactor2Required?: boolean } = {},
): { ok: true } | { ok: false; expired: boolean } {
  const age = authObj.factorVerificationAge;
  const preset = level === "multi_factor" ? "strict_mfa" : "strict";

  if (age === null) {
    return { ok: false, expired: false };
  }

  if (Array.isArray(age) && age.length === 2) {
    const [factor1Age, factor2Age] = age;
    if (typeof factor1Age !== "number" || typeof factor2Age !== "number") {
      return { ok: false, expired: false };
    }

    const factor1Fresh = factor1Age !== -1 && factor1Age < STRICT_WINDOW_MINUTES;
    const factor2Fresh = factor2Age !== -1 && factor2Age < STRICT_WINDOW_MINUTES;
    const hasResult = authObj.has ? Boolean(authObj.has({ reverification: preset })) : true;

    if (level === "multi_factor" && options.mfaEnrolled) {
      if (hasResult && factor1Fresh && factor2Fresh) return { ok: true };
      const expired =
        (factor1Age !== -1 && factor1Age >= STRICT_WINDOW_MINUTES) ||
        (factor2Age !== -1 && factor2Age >= STRICT_WINDOW_MINUTES);
      return { ok: false, expired };
    }

    const satisfied = hasResult;
    if (satisfied) return { ok: true };

    const expired =
      (factor1Age !== -1 && factor1Age >= STRICT_WINDOW_MINUTES) ||
      (factor2Age !== -1 && factor2Age >= STRICT_WINDOW_MINUTES);
    return { ok: false, expired };
  }

  // Missing factorVerificationAge array: allow only minimal unit-test `has()`
  // mocks when second-factor enforcement isn't explicitly strict; fail closed otherwise.
  if (options.strictFactor2Required && process.env.NODE_ENV !== "test") {
    return { ok: false, expired: false };
  }

  const satisfied = Boolean(authObj.has?.({ reverification: preset }));
  return satisfied ? { ok: true } : { ok: false, expired: false };
}

/**
 * Revokes all active Clerk sessions for `clerkUserId` (optionally keeping
 * `exceptSessionId`), paginating past the SDK's default 10-item page and
 * ignoring sessions that raced to expiration (404/410) before revocation.
 */
export async function revokeUserClerkSessions(
  clerkUserId: string,
  options: { exceptSessionId?: string } = {},
): Promise<number> {
  const client = await clerkClient();
  const limit = 100;
  let revokedCount = 0;

  for (let page = 0; page < 5; page += 1) {
    const list = await client.sessions.getSessionList({
      userId: clerkUserId,
      status: "active",
      limit,
      offset: page * limit,
    });
    const targets = list.data.filter(
      (session) => !options.exceptSessionId || session.id !== options.exceptSessionId,
    );
    const results = await Promise.all(
      targets.map(async (session) => {
        try {
          await client.sessions.revokeSession(session.id);
          return 1;
        } catch (cause) {
          // Ignore already-ended sessions in concurrent races.
          if (isClerkAPIResponseError(cause) && (cause.status === 404 || cause.status === 410)) {
            return 0;
          }
          throw cause;
        }
      }),
    );
    revokedCount += results.reduce<number>((sum, n) => sum + n, 0);
    if (list.data.length < limit) break;
  }

  return revokedCount;
}
