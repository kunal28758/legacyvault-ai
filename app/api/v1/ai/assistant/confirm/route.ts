import { auth } from "@clerk/nextjs/server";
import { z } from "zod";

import {
  assertValidCopilotConfirmation,
  consumeVerifiedCopilotJtiAsync,
  requiredStepUpForCopilot,
} from "@/lib/ai/command-confirmation";
import { ApiError } from "@/lib/api/errors";
import { withApi } from "@/lib/api/with-api";
import { audit } from "@/lib/audit/audit.service";
import { assertEnrolledMfa, evaluateReverification, fetchClerkMfaSnapshot } from "@/lib/auth/mfa";
import { assertAccountActive } from "@/lib/auth/require-user";
import { COPILOT_COMMAND_KINDS } from "@/lib/validators/ai.validators";

const confirmBodySchema = z.object({
  confirmationToken: z.string().min(10).max(2_048),
  kind: z.enum(COPILOT_COMMAND_KINDS),
  params: z.record(z.string(), z.unknown()).optional(),
});

type Body = z.infer<typeof confirmBodySchema>;

/**
 * Verifies single-use, session/user/parameter-bound Copilot command tokens
 * before executing sensitive multi-step assistant mutations. For step-up gated
 * commands, MFA & reverification are checked before consuming the jti so a
 * cancelled verification modal does not permanently burn the card's token.
 */
export const POST = withApi<Body>(
  {
    auth: "user",
    rateLimit: "sensitive",
    schema: { body: confirmBodySchema },
    auditAction: "ai.assistant_command_confirmed",
    auditResourceType: "ai",
  },
  async ({ user, body, correlationId, ip, request }) => {
    assertAccountActive(user);
    const authObj = await auth();
    const sessionId = authObj.sessionId;
    if (!sessionId) throw ApiError.unauthenticated();

    try {
      const { jti, exp } = assertValidCopilotConfirmation({
        token: body.confirmationToken,
        userId: user.id,
        sessionId,
        kind: body.kind,
        params: body.params,
      });

      const stepUp = requiredStepUpForCopilot(body.kind, body.params);
      const mfaSnapshot = stepUp.mfaPolicy ? await fetchClerkMfaSnapshot(user) : undefined;
      if (stepUp.mfaPolicy === "required") {
        await assertEnrolledMfa(user, mfaSnapshot);
      }
      if (stepUp.reverification) {
        const verdict = evaluateReverification(authObj, stepUp.reverification, {
          mfaEnrolled: mfaSnapshot?.enrolled ?? false,
          strictFactor2Required: stepUp.mfaPolicy === "required",
        });
        if (!verdict.ok) {
          throw ApiError.reverificationRequired(stepUp.reverification, {
            expired: verdict.expired,
          });
        }
      }

      await consumeVerifiedCopilotJtiAsync(jti, exp);

      await audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: "ai.assistant_command_confirmed",
        resourceType: "ai",
        outcome: "SUCCESS",
        metadata: { kind: body.kind, jti },
        ipAddress: ip,
        userAgent: request.headers.get("user-agent"),
        correlationId,
      });

      return { verified: true };
    } catch (error) {
      const apiErr =
        error instanceof ApiError ? error : ApiError.forbidden("Invalid confirmation.");
      await audit.log({
        actorId: user.id,
        actorRole: user.role,
        action:
          apiErr.code === "DUPLICATE"
            ? "ai.command_replay_rejected"
            : "ai.command_confirmation_rejected",
        resourceType: "ai",
        outcome: "DENIED",
        metadata: { kind: body.kind, code: apiErr.code },
        ipAddress: ip,
        userAgent: request.headers.get("user-agent"),
        correlationId,
      });
      throw apiErr;
    }
  },
);
