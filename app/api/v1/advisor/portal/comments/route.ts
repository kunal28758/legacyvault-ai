import { cookies } from "next/headers";

import { withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";
import {
  createAdvisorCommentBodySchema,
  type CreateAdvisorCommentBody,
} from "@/lib/validators/advisor.validators";

export const POST = withApi<CreateAdvisorCommentBody>(
  {
    auth: "public",
    rateLimit: "default",
    schema: { body: createAdvisorCommentBodySchema },
    auditAction: "advisor_comment.created",
    auditResourceType: "advisor_comment",
  },
  async ({ body, correlationId }) => {
    const store = await cookies();
    const tokenCookie = store.get(advisorService.ADVISOR_COOKIE_NAME)?.value;
    return advisorService.postAdvisorComment(tokenCookie, body, correlationId);
  },
);
