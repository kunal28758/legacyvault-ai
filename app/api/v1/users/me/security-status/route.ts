import { clerkClient } from "@clerk/nextjs/server";

import { withApi } from "@/lib/api/with-api";
import { fetchClerkMfaSnapshot } from "@/lib/auth/mfa";
import { createUserClient } from "@/lib/db/server";
import * as dmsRepository from "@/lib/repositories/dms.repository";

const ACTIVE_DMS_STATUSES = new Set([
  "ACTIVE",
  "REMINDER_SENT",
  "GRACE_PERIOD",
  "ESCALATING",
  "RELEASING",
  "PAUSED",
  "RELEASED",
]);

/**
 * Returns authoritative live Clerk MFA factor availability + current DMS MFA
 * dependency state. Fails closed (`503 AUTH_PROVIDER_UNAVAILABLE`) if Clerk
 * cannot be verified.
 */
export const GET = withApi(
  {
    auth: "user",
    rateLimit: "default",
    auditAction: "security.status_read",
    auditResourceType: "user",
  },
  async ({ user }) => {
    const db = await createUserClient();
    const sessionsPromise = clerkClient()
      .then((client) =>
        client.sessions.getSessionList({
          userId: user.clerkUserId,
          status: "active",
          limit: 100,
        }),
      )
      .then((sessions) => sessions.totalCount ?? sessions.data.length)
      .catch(() => null);

    const [snapshot, dmsRow, activeSessionsCount] = await Promise.all([
      fetchClerkMfaSnapshot(user),
      dmsRepository.findForUser(db, user.id),
      sessionsPromise,
    ]);

    const dmsStatus = dmsRow?.status ?? null;
    const dmsRequiresMfa = dmsStatus ? ACTIVE_DMS_STATUSES.has(dmsStatus) : false;

    const record = dmsRow as (typeof dmsRow & { recovery_hold_until?: string | null }) | null;

    return {
      mfaEnrolled: snapshot.enrolled,
      twoFactorEnabled: snapshot.twoFactorEnabled,
      totpEnabled: snapshot.totpEnabled,
      backupCodeEnabled: snapshot.backupCodeEnabled,
      supportedSecondFactors: snapshot.supportedSecondFactors,
      unsupportedSecondFactors: snapshot.unsupportedSecondFactors,
      dmsStatus,
      dmsRequiresMfa,
      recoveryHoldUntil: record?.recovery_hold_until ?? null,
      activeSessionsCount,
    };
  },
);
