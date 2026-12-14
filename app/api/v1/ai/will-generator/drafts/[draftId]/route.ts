import { withApi } from "@/lib/api/with-api";
import * as willGeneratorService from "@/lib/services/ai/will-generator.service";
import {
  updateWillDraftBodySchema,
  willDraftIdParamSchema,
  type UpdateWillDraftBody,
} from "@/lib/validators/will-generator.validators";

type Params = { draftId: string };

export const GET = withApi<undefined, undefined, Params>(
  {
    auth: "user",
    rateLimit: "read",
    schema: { params: willDraftIdParamSchema },
  },
  async ({ user, params }) => willGeneratorService.getDraft(user, params.draftId),
);

export const PATCH = withApi<UpdateWillDraftBody, undefined, Params>(
  {
    auth: "user",
    rateLimit: "default",
    schema: { params: willDraftIdParamSchema, body: updateWillDraftBodySchema },
    auditAction: "ai_draft.user_version_added",
    auditResourceType: "ai_draft",
  },
  async ({ user, params, body, correlationId }) =>
    willGeneratorService.editDraft(user, params.draftId, body, correlationId),
);
