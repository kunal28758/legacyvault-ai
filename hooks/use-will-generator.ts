"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";

import { apiClient } from "@/lib/client/api-client";
import { downloadFile } from "@/lib/client/download";
import { queryKeys } from "@/lib/client/query-keys";
import type { WillDraftDetail, WillDraftSummary } from "@/lib/types/will-generator";
import type {
  CreateWillDraftBody,
  RegenerateWillDraftBody,
  UpdateWillDraftBody,
} from "@/lib/validators/will-generator.validators";

export function useWillDrafts(): UseQueryResult<{ items: WillDraftSummary[] }> {
  return useQuery({
    queryKey: queryKeys.ai.willDrafts(),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ items: WillDraftSummary[] }>(
        "/ai/will-generator/drafts",
        { signal },
      );
      return data;
    },
  });
}

export function useWillDraft(draftId: string | null): UseQueryResult<WillDraftDetail> {
  return useQuery({
    queryKey: queryKeys.ai.willDraft(draftId ?? "none"),
    enabled: Boolean(draftId),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<WillDraftDetail>(
        `/ai/will-generator/drafts/${draftId}`,
        { signal },
      );
      return data;
    },
  });
}

export function useGenerateWillDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateWillDraftBody) => {
      const { data } = await apiClient.post<WillDraftDetail>("/ai/will-generator/drafts", body);
      return data;
    },
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.ai.willDraft(detail.id), detail);
      await queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.ai.interactions() });
    },
  });
}

export function useSaveWillDraftEdit(draftId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateWillDraftBody) => {
      const { data } = await apiClient.patch<WillDraftDetail>(
        `/ai/will-generator/drafts/${draftId}`,
        body,
      );
      return data;
    },
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.ai.willDraft(detail.id), detail);
      await queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
    },
  });
}

export function useRegenerateWillDraft(draftId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: RegenerateWillDraftBody) => {
      const { data } = await apiClient.post<WillDraftDetail>(
        `/ai/will-generator/drafts/${draftId}/regenerate`,
        body,
      );
      return data;
    },
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.ai.willDraft(detail.id), detail);
      await queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.ai.interactions() });
    },
  });
}

export function useConfirmWillDraft(draftId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (versionId: string) => {
      const { data } = await apiClient.post<WillDraftDetail>(
        `/ai/will-generator/drafts/${draftId}/confirm`,
        { confirmed: true, versionId },
      );
      return data;
    },
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.ai.willDraft(detail.id), detail);
      await queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
    },
  });
}

export function useExportWillDraftPdf() {
  return useCallback(async (draftId: string) => {
    const { data } = await apiClient.download(`/ai/will-generator/drafts/${draftId}/export`);
    downloadFile(data.blob, data.filename ?? "legacyvault-ai-will.pdf");
  }, []);
}
