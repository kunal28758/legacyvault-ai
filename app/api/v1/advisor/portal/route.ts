import { cookies } from "next/headers";

import { withApi } from "@/lib/api/with-api";
import * as advisorService from "@/lib/services/advisor.service";

export const GET = withApi(
  {
    auth: "public",
    rateLimit: "read",
  },
  async () => {
    const store = await cookies();
    const tokenCookie = store.get(advisorService.ADVISOR_COOKIE_NAME)?.value;
    return advisorService.getAdvisorPortalView(tokenCookie);
  },
);
