import { withApi } from "@/lib/api/with-api";
import * as assistantService from "@/lib/services/ai/assistant.service";
import { copilotCommandBodySchema, type CopilotCommandBody } from "@/lib/validators/ai.validators";

/**
 * Interactive Copilot command planner (Phase 1 voice & action copilot).
 *
 * Returns a Zod-validated action plan (`generate_will_draft`, `create_beneficiary`,
 * `create_asset`, `dms_check_in`, `navigate`, or `answer`) without mutating
 * any records on its own.
 */
export const maxDuration = 120;

export const POST = withApi<CopilotCommandBody>(
  {
    auth: "user",
    rateLimit: "ai",
    schema: { body: copilotCommandBodySchema },
    auditAction: "ai.assistant_command",
    auditResourceType: "ai",
  },
  async ({ user, body, request, correlationId }) =>
    assistantService.planAssistantCommand(user, body, correlationId, request.signal),
);
