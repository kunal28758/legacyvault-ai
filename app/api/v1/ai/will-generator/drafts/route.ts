import { withApi } from "@/lib/api/with-api";
import * as willGeneratorService from "@/lib/services/ai/will-generator.service";
import {
  createWillDraftBodySchema,
  type CreateWillDraftBody,
} from "@/lib/validators/will-generator.validators";

export const maxDuration = 120;

export const GET = withApi(
  {
    auth: "user",
    rateLimit: "read",
  },
  async ({ user }) => willGeneratorService.listDrafts(user),
);

export const POST = withApi<CreateWillDraftBody>(
  {
    auth: "user",
    rateLimit: "ai",
    schema: { body: createWillDraftBodySchema },
    auditAction: "ai_draft.generated",
    auditResourceType: "ai_draft",
  },
  async ({ user, body, correlationId, request }) =>
    willGeneratorService.generateDraft(user, body, correlationId, request.signal),
);
