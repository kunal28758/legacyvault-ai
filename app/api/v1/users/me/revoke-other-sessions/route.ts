import { auth, clerkClient } from "@clerk/nextjs/server";

import { ApiError } from "@/lib/api/errors";
import { withApi } from "@/lib/api/with-api";
import { audit } from "@/lib/audit/audit.service";

/**
 * Revokes every active session belonging to the signed-in user except the
 * current session. Requires recent step-up verification (and factor-2 when MFA
 * is enrolled).
 */
export const POST = withApi(
  {
    auth: "user",
    rateLimit: "sensitive",
    mfaPolicy: "if_enrolled",
    reverification: "multi_factor",
    auditAction: "security.sessions_revoked",
    auditResourceType: "session",
  },
  async ({ user, correlationId, ip, request }) => {
    const { sessionId: currentSessionId } = await auth();
    if (!currentSessionId) throw ApiError.unauthenticated();

    let revokedCount = 0;
    try {
      const client = await clerkClient();
      const list = await client.sessions.getSessionList({
        userId: user.clerkUserId,
        status: "active",
      });

      const others = list.data.filter((s) => s.id !== currentSessionId);
      for (const session of others) {
        await client.sessions.revokeSession(session.id);
        revokedCount += 1;
      }
    } catch (cause) {
      throw ApiError.authProviderUnavailable(cause);
    }

    await audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: "security.sessions_revoked",
      resourceType: "session",
      outcome: "SUCCESS",
      metadata: { revokedCount },
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
      correlationId,
    });

    return { revokedCount };
  },
);
