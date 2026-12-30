"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";

import { ApiError, apiClient } from "@/lib/client/api-client";
import { queryKeys } from "@/lib/client/query-keys";
import type { AssetKind } from "@/lib/types/asset";
import type { DocumentProfile } from "@/lib/types/document-profile";
import { declaredMimeType } from "@/lib/uploads/file-types";
import type {
  DocumentDetail,
  DocumentListResult,
  DocumentShare,
  DocumentSummary,
  FolderSummary,
  SignedAccess,
  UploadOutcome,
  UploadTicket,
} from "@/lib/types/document";

/**
 * Document and folder hooks (FR-H001–H010).
 *
 * Signed URLs are fetched on demand and never cached: each one is short-lived
 * and single-purpose, so holding one in a query cache would only create a
 * window where a stale link is handed out.
 */
export interface DocumentFilters {
  folderId?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export function useDocuments(
  filters: DocumentFilters = {},
  options: { enabled?: boolean } = {},
): UseQueryResult<DocumentListResult> {
  const query = {
    ...(filters.folderId ? { folderId: filters.folderId } : {}),
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.page ? { page: filters.page } : {}),
    ...(filters.limit ? { limit: filters.limit } : {}),
  };

  return useQuery({
    queryKey: queryKeys.documents.list(query),
    enabled: options.enabled ?? true,
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<DocumentListResult>("/documents", { query, signal });
      return data;
    },
    placeholderData: (previous) => previous,
  });
}

export function useDocument(id: string | null): UseQueryResult<DocumentDetail> {
  return useQuery({
    queryKey: queryKeys.documents.detail(id ?? "none"),
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<DocumentDetail>(`/documents/${id}`, { signal });
      return data;
    },
  });
}

export function useFolders(): UseQueryResult<{ items: FolderSummary[] }> {
  return useQuery({
    queryKey: queryKeys.documents.folders(),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ items: FolderSummary[] }>("/documents/folders", {
        signal,
      });
      return data;
    },
  });
}

function useInvalidateDocuments() {
  const queryClient = useQueryClient();
  return (options?: { docsOnly?: boolean }) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
    if (options?.docsOnly) return;
    // Documents affect plan completeness, DMS release scope, and audit activity.
    void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.deadManSwitch.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.activity.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
  };
}

export function useRenameDocument() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: async ({
      id,
      name,
      folderId,
    }: {
      id: string;
      name?: string;
      folderId?: string | null;
    }) => {
      const { data } = await apiClient.patch<DocumentSummary>(`/documents/${id}`, {
        ...(name !== undefined ? { name } : {}),
        ...(folderId !== undefined ? { folderId } : {}),
      });
      return data;
    },
    onMutate: async ({ id, name, folderId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.documents.all() });
      const previous = queryClient.getQueriesData<DocumentListResult>({
        queryKey: queryKeys.documents.all(),
      });
      queryClient.setQueriesData<DocumentListResult>(
        { queryKey: queryKeys.documents.all() },
        (current) => {
          if (!current || !Array.isArray(current.items)) return current;
          return {
            ...current,
            items: current.items.map((doc) =>
              doc.id === id
                ? {
                    ...doc,
                    ...(name !== undefined ? { name } : {}),
                    ...(folderId !== undefined ? { folderId } : {}),
                  }
                : doc,
            ),
          };
        },
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      for (const [key, data] of ctx?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSuccess: (updated, vars) => {
      queryClient.setQueryData<DocumentDetail>(queryKeys.documents.detail(updated.id), (prev) =>
        prev ? { ...prev, ...updated } : prev,
      );
      invalidate({ docsOnly: vars.folderId === undefined });
    },
  });
}

/** Saves the owner's category and dates for a document (PATCH /documents/:id). */
export function useUpdateDocumentProfile() {
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: async ({ id, profile }: { id: string; profile: DocumentProfile }) => {
      const { data } = await apiClient.patch<DocumentSummary>(`/documents/${id}`, { profile });
      return data;
    },
    onSuccess: () => invalidate(),
  });
}

/**
 * Links a document to an asset as supporting evidence (`attach_document()`
 * re-checks that both belong to the caller, and audits the link).
 */
export function useLinkDocument() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      documentId,
      resourceType,
      resourceId,
    }: {
      documentId: string;
      resourceType: AssetKind;
      resourceId: string;
    }) => {
      const { data } = await apiClient.post<{ attachmentId: string }>(
        `/documents/${documentId}/attachments`,
        { resourceType, resourceId },
      );
      return data;
    },
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.assets.all() });
    },
  });
}

/** Removes a supporting-document link (`detach_document()`, audited). */
export function useUnlinkDocument() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      documentId,
      attachmentId,
    }: {
      documentId: string;
      attachmentId: string;
    }) => {
      const { data } = await apiClient.delete<{ id: string }>(
        `/documents/${documentId}/attachments/${attachmentId}`,
      );
      return data;
    },
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.assets.all() });
    },
  });
}

export function useDeleteDocument() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await apiClient.delete<{ id: string }>(`/documents/${id}`, {
        confirmed: true,
      });
      return data;
    },
    onMutate: async (deletedId) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.documents.all() });
      const previous = queryClient.getQueriesData<DocumentListResult>({
        queryKey: queryKeys.documents.all(),
      });
      queryClient.setQueriesData<DocumentListResult>(
        { queryKey: queryKeys.documents.all() },
        (current) => {
          if (!current || !Array.isArray(current.items)) return current;
          const nextItems = current.items.filter((doc) => doc.id !== deletedId);
          if (nextItems.length === current.items.length) return current;
          return {
            ...current,
            items: nextItems,
            total: Math.max(0, current.total - 1),
          };
        },
      );
      return { previous };
    },
    onError: (_err, _deletedId, ctx) => {
      for (const [key, data] of ctx?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSuccess: (_data, deletedId) => {
      queryClient.removeQueries({ queryKey: queryKeys.documents.detail(deletedId) });
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.assets.all() });
    },
  });
}

export function useShareDocument() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, beneficiaryId }: { id: string; beneficiaryId: string }) => {
      const { data } = await apiClient.post<{
        shares: DocumentShare[];
        accessEmailSent: boolean;
        /** `existing`: they already hold the one live link, which now shows it. */
        accessLink?: "new" | "existing" | "none";
      }>(`/documents/${id}/share`, { beneficiaryId, confirmed: true });
      return data;
    },
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all() });
    },
  });
}

export function useUnshareDocument() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, beneficiaryId }: { id: string; beneficiaryId: string }) => {
      const { data } = await apiClient.delete<DocumentShare[]>(
        `/documents/${id}/share/${beneficiaryId}`,
      );
      return data;
    },
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all() });
    },
  });
}

export function useCreateFolder() {
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: async ({ name, parentId }: { name: string; parentId?: string | null }) => {
      const { data } = await apiClient.post<FolderSummary>("/documents/folders", {
        name,
        parentId: parentId ?? null,
      });
      return data;
    },
    onSuccess: () => invalidate({ docsOnly: true }),
  });
}

/**
 * Fetches a signed link and hands it straight to the caller.
 *
 * Not a query: the link expires in minutes, so caching one would only make it
 * possible to hand out a dead URL.
 */
export function useDocumentAccess() {
  return useCallback(
    async (id: string, mode: "download" | "preview" = "download"): Promise<SignedAccess> => {
      const { data } = await apiClient.get<SignedAccess>(`/documents/${id}/${mode}`);
      return data;
    },
    [],
  );
}

/* ── Upload ───────────────────────────────────────────────────────────────── */

/**
 * Where an upload is, as the browser tracks it. The server's session status
 * is the authority; these stages are how the browser narrates reaching it.
 */
export type UploadPhase = "validating" | "uploading" | "saving";

export interface UploadRequest {
  kind: "DOCUMENT" | "DOCUMENT_VERSION" | "VIDEO";
  file: File;
  folderId?: string | null;
  documentId?: string;
  title?: string;
  description?: string | null;
  deliveryCondition?: "IMMEDIATE" | "DEAD_MAN_SWITCH" | "EMERGENCY_ACCESS";
  onProgress?: (percent: number) => void;
  onPhase?: (phase: UploadPhase, uploadId?: string) => void;
  /** Aborting cancels the transfer; a completion already running on the server finishes there. */
  signal?: AbortSignal;
}

export interface UploadCompletion {
  title?: string;
  description?: string | null;
  deliveryCondition?: UploadRequest["deliveryCondition"];
}

/** Thrown when the user cancels; callers treat it as a choice, not a failure. */
export class UploadCancelledError extends Error {
  constructor() {
    super("The upload was cancelled.");
    this.name = "UploadCancelledError";
  }
}

/** PUTs the bytes to the signed URL, reporting real progress. */
function putToSignedUrl(
  url: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadCancelledError());
    const request = new XMLHttpRequest();
    let stallTimer: number | undefined;
    let timedOut = false;
    const resetStall = () => {
      if (stallTimer !== undefined) window.clearTimeout(stallTimer);
      stallTimer = window.setTimeout(() => {
        timedOut = true;
        request.abort();
      }, 60_000);
    };
    const onAbort = () => request.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const done = () => {
      if (stallTimer !== undefined) window.clearTimeout(stallTimer);
      signal?.removeEventListener("abort", onAbort);
    };

    request.open("PUT", url);
    request.setRequestHeader("content-type", contentType);
    resetStall();
    request.upload.onprogress = (event) => {
      resetStall();
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      done();
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error("The file could not be uploaded. Please try again."));
    };
    request.onerror = () => {
      done();
      reject(new Error("The upload was interrupted. Check your connection and try again."));
    };
    request.onabort = () => {
      done();
      reject(
        timedOut
          ? new Error("The upload stalled. Check your connection and try again.")
          : new UploadCancelledError(),
      );
    };
    request.send(file);
  });
}

const STATUS_POLL_INTERVAL_MS = 3_000;
/**
 * Longer than the server's staleness window (2 minutes), after which an
 * abandoned completion is reported as retryable rather than in progress.
 */
const STATUS_POLL_LIMIT_MS = 150_000;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        reject(new UploadCancelledError());
      },
      { once: true },
    );
  });
}

/**
 * Finishes an upload server-side: size and content checks, then promotion into
 * the vault.
 *
 * If the completion request itself is lost (a dropped connection, a proxy
 * timeout) or another request is already completing the file, the session
 * status is polled until it settles — with a hard ceiling, so the browser can
 * never show "Saving…" indefinitely. Callers use this directly to retry.
 */
export async function completeUploadRequest(
  uploadId: string,
  completion: UploadCompletion = {},
  signal?: AbortSignal,
): Promise<UploadOutcome> {
  let outcome: UploadOutcome;
  try {
    const { data } = await apiClient.post<UploadOutcome>(
      `/documents/uploads/${uploadId}/complete`,
      {
        ...(completion.title ? { title: completion.title } : {}),
        ...(completion.description !== undefined ? { description: completion.description } : {}),
        ...(completion.deliveryCondition
          ? { deliveryCondition: completion.deliveryCondition }
          : {}),
      },
      { signal },
    );
    outcome = data;
  } catch (error) {
    if (signal?.aborted) throw new UploadCancelledError();
    // A validation or authorization answer is final; only a lost response or
    // a server error is worth checking on.
    if (error instanceof ApiError && error.isClientError) throw error;
    outcome = await readUploadStatus(uploadId, signal);
  }

  const deadline = Date.now() + STATUS_POLL_LIMIT_MS;
  let pollDelayMs = 500;
  while (outcome.inProgress) {
    if (Date.now() > deadline) {
      return {
        ...outcome,
        inProgress: false,
        retryable: true,
        rejectionReason: "Saving the file is taking longer than expected. Try again.",
      };
    }
    await wait(pollDelayMs, signal);
    pollDelayMs = Math.min(STATUS_POLL_INTERVAL_MS, pollDelayMs * 2);
    outcome = await readUploadStatus(uploadId, signal);
  }
  return outcome;
}

async function readUploadStatus(uploadId: string, signal?: AbortSignal): Promise<UploadOutcome> {
  const { data } = await apiClient.get<UploadOutcome>(`/documents/uploads/${uploadId}`, {
    signal,
  });
  return data;
}

/**
 * The full two-step upload: session, bytes, completion.
 *
 * The browser never learns the storage path — it PUTs to a short-lived signed
 * URL the server minted for a key it derived, and the file becomes part of the
 * vault only once the server has measured and checked what arrived.
 */
export function useUpload() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: UploadRequest): Promise<UploadOutcome> => {
      const uploadKind = request.kind === "VIDEO" ? "VIDEO" : "DOCUMENT";
      const mimeType = declaredMimeType(uploadKind, request.file);

      request.onPhase?.("validating");
      const { data: ticket } = await apiClient.post<UploadTicket>(
        "/documents/uploads",
        {
          kind: request.kind,
          name: request.file.name,
          mimeType,
          sizeBytes: request.file.size,
          ...(request.folderId !== undefined ? { folderId: request.folderId } : {}),
          ...(request.documentId ? { documentId: request.documentId } : {}),
        },
        { signal: request.signal },
      );

      request.onPhase?.("uploading", ticket.uploadId);
      await putToSignedUrl(
        ticket.uploadUrl,
        request.file,
        mimeType,
        request.onProgress,
        request.signal,
      );

      request.onPhase?.("saving", ticket.uploadId);
      return await completeUploadRequest(
        ticket.uploadId,
        {
          title: request.title,
          description: request.description,
          deliveryCondition: request.deliveryCondition,
        },
        request.signal,
      );
    },
    onSuccess: (outcome) => {
      if (outcome.status !== "PROMOTED") return;
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.videos.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.securityStatus() });
    },
  });
}

/** Re-runs the server-side half of an upload whose completion did not finish. */
export function useRetryUpload() {
  const invalidate = useInvalidateDocuments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      uploadId,
      completion,
      signal,
    }: {
      uploadId: string;
      completion?: UploadCompletion;
      signal?: AbortSignal;
    }) => completeUploadRequest(uploadId, completion, signal),
    onSuccess: (outcome) => {
      if (outcome.status !== "PROMOTED") return;
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.videos.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.securityStatus() });
    },
  });
}
