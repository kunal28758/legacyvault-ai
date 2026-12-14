import { withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";
import {
  advisorCommentIdParamSchema,
  resolveAdvisorCommentBodySchema,
  type ResolveAdvisorCommentBody,
} from "@/lib/validators/advisor.validators";

type Params = { commentId: string };

export const PATCH = withApi<ResolveAdvisorCommentBody, undefined, Params>(
  {
    auth: "user",
    rateLimit: "default",
    schema: { params: advisorCommentIdParamSchema, body: resolveAdvisorCommentBodySchema },
    auditAction: "advisor_comment.updated",
    auditResourceType: "advisor_comment",
  },
  async ({ user, params, body, correlationId }) =>
    advisorService.resolveComment(user, params.commentId, body.resolved, correlationId),
);
