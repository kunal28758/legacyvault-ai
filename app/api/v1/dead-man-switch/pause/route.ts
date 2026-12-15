import { withApi } from "@/lib/api/with-api";
import * as dmsService from "@/lib/services/dms.service";
import { dmsActionBodySchema } from "@/lib/validators/dms.validators";

type Body = { confirmed: true };

/** Pauses the countdown; requires enrolled MFA + multi-factor step-up. */
export const POST = withApi<Body>(
  {
    auth: "user",
    rateLimit: "sensitive",
    mfaPolicy: "required",
    reverification: "multi_factor",
    schema: { body: dmsActionBodySchema },
    auditAction: "dms.paused",
    auditResourceType: "dead_man_switch",
  },
  async ({ user, correlationId, mfaSnapshot }) =>
    dmsService.pause(user, correlationId, { mfaSnapshot }),
);
