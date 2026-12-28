import { withApi } from "@/lib/api/with-api";
import * as willGeneratorService from "@/lib/services/ai/will-generator.service";
import {
  confirmWillDraftBodySchema,
  willDraftIdParamSchema,
  type ConfirmWillDraftBody,
} from "@/lib/validators/will-generator.validators";

type Params = { draftId: string };

export const POST = withApi<ConfirmWillDraftBody, undefined, Params>(
  {
    auth: "user",
    rateLimit: "sensitive",
    mfaPolicy: "if_enrolled",
    reverification: "multi_factor",
    schema: { params: willDraftIdParamSchema, body: confirmWillDraftBodySchema },
    auditAction: "ai_draft.confirmed",
    auditResourceType: "ai_draft",
  },
  async ({ user, params, body, correlationId }) =>
    willGeneratorService.confirmDraft(user, params.draftId, body, correlationId),
);
