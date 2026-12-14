import { withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";
import { advisorReviewIdParamSchema } from "@/lib/validators/advisor.validators";

type Params = { id: string };

export const DELETE = withApi<undefined, undefined, Params>(
  {
    auth: "user",
    rateLimit: "default",
    schema: { params: advisorReviewIdParamSchema },
    auditAction: "advisor_review.revoked",
    auditResourceType: "advisor_review",
  },
  async ({ user, params, correlationId }) =>
    advisorService.revokeReviewInvite(user, params.id, correlationId),
);
