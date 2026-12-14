import { NextResponse } from "next/server";

import { jsonSuccess, withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";
import { accessCookieOptions } from "@/lib/security/access-cookie";
import {
  advisorExchangeBodySchema,
  type AdvisorExchangeBody,
} from "@/lib/validators/advisor.validators";

export const POST = withApi<AdvisorExchangeBody>(
  {
    auth: "public",
    rateLimit: "accessExchange",
    schema: { body: advisorExchangeBodySchema },
    auditAction: "advisor_portal.exchanged",
    auditResourceType: "advisor_review",
  },
  async ({ body, correlationId }) => {
    const result = await advisorService.exchangeAdvisorToken(body.token, correlationId);
    const response = jsonSuccess({ ok: true }, { correlationId });
    response.cookies.set(advisorService.ADVISOR_COOKIE_NAME, result.cookieValue, {
      ...accessCookieOptions(result.maxAge),
      path: advisorService.ADVISOR_COOKIE_PATH,
    });
    return response as NextResponse;
  },
);
