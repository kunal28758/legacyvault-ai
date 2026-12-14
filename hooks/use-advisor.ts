"use client";

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";

import { apiClient } from "@/lib/client/api-client";
import { queryKeys } from "@/lib/client/query-keys";
import type { AdvisorComment, AdvisorReview, CreateAdvisorReviewResult } from "@/lib/types/advisor";
import type { CreateAdvisorReviewBody } from "@/lib/validators/advisor.validators";

export function useAdvisorReviews(): UseQueryResult<{ items: AdvisorReview[] }> {
  return useQuery({
    queryKey: queryKeys.advisor.reviews(),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ items: AdvisorReview[] }>("/advisor/reviews", {
        signal,
      });
      return data;
    },
  });
}

export function useCreateAdvisorReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateAdvisorReviewBody) => {
      const { data } = await apiClient.post<CreateAdvisorReviewResult>("/advisor/reviews", body);
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.advisor.reviews() });
    },
  });
}

export function useRevokeAdvisorReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (reviewId: string) => {
      const { data } = await apiClient.delete<{ revoked: true }>(`/advisor/reviews/${reviewId}`);
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.advisor.reviews() });
    },
  });
}

export function useResolveAdvisorComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ commentId, resolved }: { commentId: string; resolved: boolean }) => {
      const { data } = await apiClient.patch<AdvisorComment>(`/advisor/comments/${commentId}`, {
        resolved,
      });
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.advisor.reviews() });
    },
  });
}
