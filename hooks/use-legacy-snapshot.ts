"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useAssets } from "@/hooks/use-assets";
import { useBeneficiaries } from "@/hooks/use-beneficiaries";
import { useDeadManSwitch } from "@/hooks/use-dead-man-switch";
import { useDocuments } from "@/hooks/use-documents";
import { useEmergencyAccess } from "@/hooks/use-emergency-access";
import { useLegacyPlanOverview } from "@/hooks/use-legacy-plan";
import { useNow } from "@/hooks/use-now";
import { useProfile, useUpdatePreferences, type UserProfile } from "@/hooks/use-profile";
import { apiClient } from "@/lib/client/api-client";
import { queryKeys } from "@/lib/client/query-keys";
import type { AssetListResult } from "@/lib/types/asset";
import type { BeneficiaryListResult } from "@/lib/types/beneficiary";
import type { DeadManSwitch } from "@/lib/types/dms";
import type { DocumentListResult } from "@/lib/types/document";
import type { EmergencyAccessOverview } from "@/lib/types/emergency-access";
import type { LegacyPlanOverview } from "@/lib/types/legacy-plan";
import { deriveActions, openActions, type LegacyAction } from "@/lib/client/action-centre";
import {
  analyzeLegacy,
  mergeActions,
  readDismissedFindings,
  type LegacyIntelligence,
} from "@/lib/client/intelligence";
import {
  buildLegacySnapshot,
  type LegacySnapshot,
  type LegacySnapshotInput,
} from "@/lib/client/legacy-snapshot";
import { readiness, type ReadinessBreakdown } from "@/lib/client/readiness";

export interface LegacyState {
  snapshot: LegacySnapshot;
  actions: LegacyAction[];
  open: LegacyAction[];
  readiness: ReadinessBreakdown;
  /** Relationship graph + deterministic findings (lib/client/intelligence). */
  intelligence: LegacyIntelligence;
  /** The loaded records everything above was derived from. */
  records: LegacySnapshotInput;
}

/**
 * The owner's legacy state, derived from the queries the app already makes.
 * TanStack Query dedupes by key, so every consumer (dashboard, Action Centre,
 * palette, Copilot) shares one set of requests. `state` stays null until the
 * profile and plan — the inputs every rule depends on — have loaded, so
 * nothing is ever computed from missing data.
 */
interface LegacyStateBootstrap {
  profile: UserProfile;
  planOverview: LegacyPlanOverview;
  beneficiaries: BeneficiaryListResult;
  financial: AssetListResult;
  physical: AssetListResult;
  digital: AssetListResult;
  documents: DocumentListResult;
  dms: DeadManSwitch | null;
  emergency: EmergencyAccessOverview;
}

export function useLegacyState(options: { enabled?: boolean } = {}): {
  state: LegacyState | null;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
} {
  const enabled = options.enabled ?? true;
  const queryClient = useQueryClient();
  const nowBucket = Math.floor(useNow(300_000) / 300_000) * 300_000;

  // One request seeds all 9 individual caches so mutations still invalidate granularly.
  const bootstrap = useQuery({
    queryKey: queryKeys.legacyState(),
    enabled,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<LegacyStateBootstrap>("/legacy-state", { signal });
      queryClient.setQueryData(queryKeys.users.me(), data.profile);
      queryClient.setQueryData(queryKeys.legacyPlan.overview(), data.planOverview);
      queryClient.setQueryData(queryKeys.beneficiaries.list({}), data.beneficiaries);
      queryClient.setQueryData(queryKeys.assets.list("FINANCIAL_ASSET", {}), data.financial);
      queryClient.setQueryData(queryKeys.assets.list("PHYSICAL_ASSET", {}), data.physical);
      queryClient.setQueryData(queryKeys.assets.list("DIGITAL_ASSET", {}), data.digital);
      queryClient.setQueryData(queryKeys.documents.list({ limit: 100 }), data.documents);
      queryClient.setQueryData(queryKeys.deadManSwitch.detail(), data.dms);
      queryClient.setQueryData(queryKeys.emergencyAccess.contacts(), data.emergency);
      return true;
    },
  });

  const slicesEnabled = enabled && !bootstrap.isPending && !bootstrap.isFetching;
  const profile = useProfile({ enabled: slicesEnabled });
  const plan = useLegacyPlanOverview({ enabled: slicesEnabled });
  const beneficiaries = useBeneficiaries({}, { enabled: slicesEnabled });
  const financial = useAssets("FINANCIAL_ASSET", {}, { enabled: slicesEnabled });
  const physical = useAssets("PHYSICAL_ASSET", {}, { enabled: slicesEnabled });
  const digital = useAssets("DIGITAL_ASSET", {}, { enabled: slicesEnabled });
  const documents = useDocuments({ limit: 100 }, { enabled: slicesEnabled });
  const dms = useDeadManSwitch({ enabled: slicesEnabled });
  const emergency = useEmergencyAccess({ enabled: slicesEnabled });

  const queries = [
    profile,
    plan,
    beneficiaries,
    financial,
    physical,
    digital,
    documents,
    dms,
    emergency,
  ];
  // Every rule reads every source, so nothing is derived until all have loaded:
  // a still-loading list must never read as "you have none".
  const loaded = queries.every((query) => query.isSuccess);

  const state = useMemo<LegacyState | null>(() => {
    if (!enabled || !loaded || !profile.data || !plan.data) return null;
    const input: LegacySnapshotInput = {
      now: nowBucket,
      profile: {
        mfaEnabled: profile.data.mfaEnabled,
        emailVerified: profile.data.emailVerified,
        alternateEmail: profile.data.alternateEmail,
        preferences: profile.data.preferences ?? {},
      },
      planOverview: plan.data,
      beneficiaries: beneficiaries.data?.items ?? [],
      assets: [
        ...(financial.data?.items ?? []),
        ...(physical.data?.items ?? []),
        ...(digital.data?.items ?? []),
      ],
      documents: documents.data?.items ?? [],
      documentTotal: documents.data?.total ?? 0,
      assetTotal:
        (financial.data?.total ?? 0) + (physical.data?.total ?? 0) + (digital.data?.total ?? 0),
      beneficiaryTotal: beneficiaries.data?.total ?? 0,
      dms: dms.data ?? null,
      emergency: emergency.data ?? null,
    };
    const snapshot = buildLegacySnapshot(input);
    const intelligence = analyzeLegacy(input, snapshot);
    const actions = mergeActions(deriveActions(snapshot), intelligence);
    return {
      snapshot,
      actions,
      open: openActions(actions),
      readiness: readiness(snapshot, intelligence.coverage),
      intelligence,
      records: input,
    };
  }, [
    enabled,
    loaded,
    nowBucket,
    profile.data,
    plan.data,
    beneficiaries.data,
    financial.data,
    physical.data,
    digital.data,
    documents.data,
    dms.data,
    emergency.data,
  ]);

  return {
    state,
    isPending: enabled && !loaded && !queries.some((query) => query.isError),
    isError: queries.some((query) => query.isError && !query.data),
    refetch: () => queries.forEach((query) => void query.refetch()),
  };
}

/**
 * Sets a heuristic finding aside, or brings it back. Stored in the owner's own
 * preferences (validated server-side, audited as user.preferences_updated); the
 * finding stays listed under "Dismissed" and returns if the records change.
 */
export function useFindingDismissal() {
  const profile = useProfile();
  const update = useUpdatePreferences();
  const toggle = async (findingId: string, dismissed: boolean) => {
    const preferences = profile.data?.preferences ?? {};
    const current = readDismissedFindings(preferences);
    const next = dismissed
      ? [...new Set([...current, findingId])].slice(-200)
      : current.filter((id) => id !== findingId);
    try {
      // Server shallow-merges keys inside preferences so concurrent updates never clobber.
      await update.mutateAsync({ preferences: { dismissedFindings: next } });
      toast.success(dismissed ? "Finding dismissed" : "Finding restored");
    } catch {
      toast.error("Could not update this finding. Please try again.");
    }
  };
  return { toggle, isPending: update.isPending };
}
