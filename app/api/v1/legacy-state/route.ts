import { withApi } from "@/lib/api/with-api";
import * as assetService from "@/lib/services/asset.service";
import * as beneficiaryService from "@/lib/services/beneficiary.service";
import * as dmsService from "@/lib/services/dms.service";
import * as documentService from "@/lib/services/document.service";
import * as emergencyService from "@/lib/services/emergency-access.service";
import * as planService from "@/lib/services/legacy-plan.service";
import * as userService from "@/lib/services/user.service";

/**
 * Single-RTT bootstrap for Command Centre and cross-entity intelligence views.
 * Authenticates once, rate-limits once, shares one React-cached Supabase client,
 * and returns the exact shapes stored under the 9 individual TanStack Query keys.
 */
export const GET = withApi(
  {
    auth: "user",
    rateLimit: "default",
    auditAction: "legacy_state.read",
    auditResourceType: "users",
  },
  async ({ user }) => {
    const [
      profile,
      planOverview,
      beneficiaries,
      financial,
      physical,
      digital,
      documents,
      dms,
      emergency,
    ] = await Promise.all([
      userService.getMe(user),
      planService.getOverview(user),
      beneficiaryService.listBeneficiaries(user, { page: 1, limit: 50 }),
      assetService.listAssets(user, "FINANCIAL_ASSET", { page: 1, limit: 100 }),
      assetService.listAssets(user, "PHYSICAL_ASSET", { page: 1, limit: 100 }),
      assetService.listAssets(user, "DIGITAL_ASSET", { page: 1, limit: 100 }),
      documentService.listDocuments(user, { page: 1, limit: 100 }),
      dmsService.getSwitch(user),
      emergencyService.getOverview(user),
    ]);

    return {
      profile,
      planOverview,
      beneficiaries,
      financial,
      physical,
      digital,
      documents,
      dms,
      emergency,
    };
  },
);
