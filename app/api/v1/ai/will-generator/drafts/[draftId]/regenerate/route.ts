import { withApi } from "@/lib/api/with-api";
import * as willGeneratorService from "@/lib/services/ai/will-generator.service";
import {
  regenerateWillDraftBodySchema,
  willDraftIdParamSchema,
  type RegenerateWillDraftBody,
} from "@/lib/validators/will-generator.validators";

export const maxDuration = 120;

type Params = { draftId: string };

export const POST = withApi<RegenerateWillDraftBody, undefined, Params>(
  {
    auth: "user",
    rateLimit: "ai",
    schema: { params: willDraftIdParamSchema, body: regenerateWillDraftBodySchema },
    auditAction: "ai_draft.regenerated",
    auditResourceType: "ai_draft",
  },
  async ({ user, params, body, correlationId, request }) =>
    willGeneratorService.regenerateDraft(user, params.draftId, body, correlationId, request.signal),
);
