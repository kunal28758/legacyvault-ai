import { z } from "zod";

import { withApi } from "@/lib/api/with-api";
import * as beneficiaryPreviewService from "@/lib/services/beneficiary-preview.service";
import { beneficiaryIdParamSchema } from "@/lib/validators/beneficiary.validators";

type Params = { id: string };

const previewQuerySchema = z.object({
  mode: z.enum(["DIRECT_SHARE", "DMS_RELEASE", "EMERGENCY_ACCESS"]).default("DIRECT_SHARE"),
});

export const GET = withApi<undefined, z.infer<typeof previewQuerySchema>, Params>(
  {
    auth: "user",
    rateLimit: "read",
    schema: { params: beneficiaryIdParamSchema, query: previewQuerySchema },
  },
  async ({ user, params, query }) =>
    beneficiaryPreviewService.previewAsBeneficiary(user, params.id, query.mode),
);
