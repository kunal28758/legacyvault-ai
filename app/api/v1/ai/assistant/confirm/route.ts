import { auth } from "@clerk/nextjs/server";
import { z } from "zod";

import { ApiError } from "@/lib/api/errors";
import { withApi } from "@/lib/api/with-api";
import { audit } from "@/lib/audit/audit.service";
import { verifyAndConsumeCopilotConfirmation } from "@/lib/ai/command-confirmation";
import { COPILOT_COMMAND_KINDS } from "@/lib/validators/ai.validators";

const confirmBodySchema = z.object({
  confirmationToken: z.string().min(10).max(2_048),
  kind: z.enum(COPILOT_COMMAND_KINDS),
  params: z.record(z.string(), z.unknown()).optional(),
});

type Body = z.infer<typeof confirmBodySchema>;

/**
 * Verifies single-use, session/user/parameter-bound Copilot command tokens
 * before executing sensitive multi-step assistant mutations.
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
    const { sessionId } = await auth();
    if (!sessionId) throw ApiError.unauthenticated();

    try {
      const { jti } = verifyAndConsumeCopilotConfirmation({
        token: body.confirmationToken,
        userId: user.id,
        sessionId,
        kind: body.kind,
        params: body.params,
      });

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
