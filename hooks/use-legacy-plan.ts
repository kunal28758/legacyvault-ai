"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";

import { apiClient } from "@/lib/client/api-client";
import { downloadFile } from "@/lib/client/download";
import { queryKeys } from "@/lib/client/query-keys";
import type {
  LegacyPlan,
  LegacyPlanOverview,
  PlanReview,
  PlanSectionKey,
  PlanVersionDetail,
  PlanVersionSummary,
  SavePlanStepResult,
} from "@/lib/types/legacy-plan";

/**
 * Legacy-plan data hooks (tasks T057–T070 client half).
 *
 * The wizard holds `lockVersion` and sends it with every save; the server
 * answers with the next one. That is the whole concurrency story on the client —
 * there is no local copy of the plan that could drift, because each save
 * returns the authoritative version to carry into the next one.
 */
export function useLegacyPlanOverview(
  options: { enabled?: boolean } = {},
): UseQueryResult<LegacyPlanOverview> {
  return useQuery({
    queryKey: queryKeys.legacyPlan.overview(),
    enabled: options.enabled ?? true,
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<LegacyPlanOverview>("/legacy-plans", { signal });
      return data;
    },
  });
}

/**
 * Opens the wizard's draft, creating one on first use.
 *
 * `POST` because it may create; `useQuery` with a mutating fetcher would be
 * wrong, so the wizard calls this once through `useMutation` on mount.
 */
export function useOpenDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post<LegacyPlan>("/legacy-plans/current");
      return data;
    },
    onSuccess: (plan) => {
      queryClient.setQueryData(queryKeys.legacyPlan.detail(plan.id), plan);
    },
  });
}

export function useLegacyPlan(id: string | null): UseQueryResult<LegacyPlan> {
  return useQuery({
    queryKey: queryKeys.legacyPlan.detail(id ?? "none"),
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<LegacyPlan>(`/legacy-plans/${id}`, { signal });
      return data;
    },
  });
}

export function usePlanVersion(
  planId: string | null,
  versionId: string | null,
): UseQueryResult<PlanVersionDetail> {
  return useQuery({
    queryKey: queryKeys.legacyPlan.version(planId ?? "none", versionId ?? "none"),
    enabled: Boolean(planId && versionId),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<PlanVersionDetail>(
        `/legacy-plans/${planId}/versions/${versionId}`,
        { signal },
      );
      return data;
    },
  });
}

export function usePlanReview(id: string | null): UseQueryResult<PlanReview> {
  return useQuery({
    queryKey: queryKeys.legacyPlan.review(id ?? "none"),
    enabled: Boolean(id),
    queryFn: async () => {
      const { data } = await apiClient.post<PlanReview>(`/legacy-plans/${id}/review`);
      return data;
    },
  });
}

export function usePlanVersions(
  id: string | null,
  options: { enabled?: boolean } = {},
): UseQueryResult<{ items: PlanVersionSummary[] }> {
  return useQuery({
    queryKey: queryKeys.legacyPlan.versions(id ?? "none"),
    enabled: Boolean(id) && (options.enabled ?? true),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ items: PlanVersionSummary[] }>(
        `/legacy-plans/${id}/versions`,
        { signal },
      );
      return data;
    },
  });
}

export function useSavePlanStep(planId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      step,
      data,
      lockVersion,
    }: {
      step: PlanSectionKey;
      data: Record<string, unknown>;
      lockVersion: number;
    }) => {
      const result = await apiClient.patch<SavePlanStepResult>(
        `/legacy-plans/${planId}/steps/${step}`,
        { data, lockVersion },
      );
      return result.data;
    },
    onSuccess: () => {
      // Saving any section changes completeness, overview percentage, and activity.
      void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.overview() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity.all() });
      if (planId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.review(planId) });
      }
    },
  });
}

export function useFinalizePlan(planId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lockVersion,
      acknowledgeIncomplete,
    }: {
      lockVersion: number;
      acknowledgeIncomplete: boolean;
    }) => {
      const { data } = await apiClient.post<{
        planId: string;
        versionId: string;
        plan: LegacyPlan;
      }>(`/legacy-plans/${planId}/finalize`, {
        confirmed: true,
        lockVersion,
        acknowledgeIncomplete,
      });
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deadManSwitch.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.activity.all() }),
      ]);
    },
  });
}

export function useCreateNewDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (fromPlanId: string) => {
      const { data } = await apiClient.post<LegacyPlan>(`/legacy-plans/${fromPlanId}/new-draft`, {
        confirmed: true,
      });
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deadManSwitch.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.activity.all() }),
      ]);
    },
  });
}

export function useDownloadPlanPdf() {
  return useCallback(async (planId: string, versionId?: string) => {
    const { data } = await apiClient.download(`/legacy-plans/${planId}/pdf`, {
      query: versionId ? { versionId } : undefined,
    });
    downloadFile(data.blob, data.filename ?? "legacyvault-will.pdf");
  }, []);
}
