import { NextResponse } from "next/server";

import { withApi } from "@/lib/api/with-api";
import * as willGeneratorService from "@/lib/services/ai/will-generator.service";
import { willDraftIdParamSchema } from "@/lib/validators/will-generator.validators";

export const runtime = "nodejs";

type Params = { draftId: string };

export const GET = withApi<undefined, undefined, Params>(
  {
    auth: "user",
    rateLimit: "read",
    schema: { params: willDraftIdParamSchema },
  },
  async ({ user, params, correlationId }) => {
    const { bytes, filename } = await willGeneratorService.exportDraftPdf(
      user,
      params.draftId,
      correlationId,
    );
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(bytes.byteLength),
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
);
