import { withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";
import {
  createAdvisorReviewBodySchema,
  type CreateAdvisorReviewBody,
} from "@/lib/validators/advisor.validators";

export const GET = withApi(
  {
    auth: "user",
    rateLimit: "read",
  },
  async ({ user }) => advisorService.listReviews(user),
);

export const POST = withApi<CreateAdvisorReviewBody>(
  {
    auth: "user",
    rateLimit: "sensitive",
    mfaPolicy: "if_enrolled",
    reverification: "multi_factor",
    schema: { body: createAdvisorReviewBodySchema },
    auditAction: "advisor_review.created",
    auditResourceType: "advisor_review",
  },
  async ({ user, body, correlationId }) =>
    advisorService.createReviewInvite(user, body, correlationId),
);
