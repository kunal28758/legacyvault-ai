import { NextResponse } from "next/server";
import { z } from "zod";

import { withApi } from "@/lib/api/with-api";
import { exportLegacyPlanPdf } from "@/lib/services/legacy-plan-pdf";
import { planIdParamSchema } from "@/lib/validators/legacy-plan.validators";

export const runtime = "nodejs";

type Params = { id: string };

const pdfQuerySchema = z.object({
  versionId: z.uuid("Unknown version.").optional(),
});

/**
 * Exports a formatted PDF of the caller's Legacy Plan or a finalized snapshot
 * version (FR-M012, Constitution V).
 */
export const GET = withApi<undefined, z.infer<typeof pdfQuerySchema>, Params>(
  {
    auth: "user",
    rateLimit: "read",
    schema: { params: planIdParamSchema, query: pdfQuerySchema },
  },
  async ({ user, params, query, correlationId }) => {
    const { bytes, filename } = await exportLegacyPlanPdf(
      user,
      params.id,
      query.versionId,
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
