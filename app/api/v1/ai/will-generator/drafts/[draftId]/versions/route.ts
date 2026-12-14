import { withApi } from "@/lib/api/with-api";
import * as willGeneratorService from "@/lib/services/ai/will-generator.service";
import { willDraftIdParamSchema } from "@/lib/validators/will-generator.validators";

type Params = { draftId: string };

export const GET = withApi<undefined, undefined, Params>(
  {
    auth: "user",
    rateLimit: "read",
    schema: { params: willDraftIdParamSchema },
  },
  async ({ user, params }) => willGeneratorService.listVersions(user, params.draftId),
);
