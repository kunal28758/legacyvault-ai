import { NextResponse } from "next/server";

import { jsonSuccess, withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";
import { accessCookieOptions } from "@/lib/security/access-cookie";

export const POST = withApi(
  {
    auth: "public",
    rateLimit: "read",
  },
  async ({ correlationId }) => {
    const response = jsonSuccess({ signedOut: true }, { correlationId });
    response.cookies.set(advisorService.ADVISOR_COOKIE_NAME, "", {
      ...accessCookieOptions(0),
      path: advisorService.ADVISOR_COOKIE_PATH,
    });
    return response as NextResponse;
  },
);
