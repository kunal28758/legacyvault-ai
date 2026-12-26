"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useClerk } from "@clerk/nextjs";

import { ApiError, ReverificationRequiredError } from "@/lib/client/api-client";
import { API_ERROR_CODES } from "@/lib/types/api";

let reverificationModalOpen = false;
const modalListeners = new Set<() => void>();

function setReverificationModalOpen(open: boolean): void {
  if (reverificationModalOpen === open) return;
  reverificationModalOpen = open;
  modalListeners.forEach((listener) => listener());
}

/** True while Clerk's step-up reverification modal is open so Base UI modals release inert/focus locks. */
export function useIsReverificationOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      modalListeners.add(listener);
      return () => modalListeners.delete(listener);
    },
    () => reverificationModalOpen,
    () => false,
  );
}

/**
 * The step-up re-authentication gate (FR-A018).
 *
 * Sensitive endpoints — decrypting a field, checking in, recovering a release,
 * deciding an emergency request, resending a link — answer 403
 * `REVERIFICATION_REQUIRED` once Clerk's verification window has lapsed. This
 * turns that answer into the prompt the person expects: Clerk's own
 * verification modal, then the original request again, exactly once.
 *
 * `__internal_openReverification` is the same entry point Clerk's own
 * `useReverification()` uses. It is called from this one module so that a
 * rename in the SDK is a single edit rather than a search across the app.
 */
export class ReverificationCancelledError extends Error {
  constructor() {
    super("Verification was cancelled.");
    this.name = "ReverificationCancelledError";
  }
}

function extractReverificationLevel(error: unknown): "first_factor" | "multi_factor" | null {
  if (error instanceof ReverificationRequiredError) {
    return error.level === "multi_factor" ? "multi_factor" : "first_factor";
  }
  if (error && typeof error === "object") {
    const rec = error as {
      errors?: Array<{ code?: string; message?: string; longMessage?: string }>;
      message?: string;
    };
    const first = rec.errors?.[0];
    const code = first?.code ?? "";
    const msg = `${first?.message ?? ""} ${first?.longMessage ?? ""} ${rec.message ?? ""}`;
    if (
      code === "session_reverification_required" ||
      /additional verification to perform this operation/i.test(msg)
    ) {
      return "first_factor";
    }
  }
  return null;
}

export function useReverifiedAction(): <T>(action: () => Promise<T>) => Promise<T> {
  const clerk = useClerk();

  return useCallback(
    async <T>(action: () => Promise<T>): Promise<T> => {
      try {
        return await action();
      } catch (error) {
        const level = extractReverificationLevel(error);
        if (!level) throw error;

        if (typeof clerk.__internal_openReverification !== "function" || clerk.loaded === false) {
          throw new ApiError(503, {
            code: API_ERROR_CODES.AUTH_PROVIDER_UNAVAILABLE,
            message: "Verification modal could not open right now. Please reload and try again.",
          });
        }

        setReverificationModalOpen(true);
        try {
          await new Promise<void>((resolve, reject) => {
            try {
              clerk.__internal_openReverification({
                level,
                afterVerification: resolve,
                afterVerificationCancelled: () => reject(new ReverificationCancelledError()),
              });
            } catch (modalError) {
              reject(
                new ApiError(503, {
                  code: API_ERROR_CODES.AUTH_PROVIDER_UNAVAILABLE,
                  message:
                    modalError instanceof Error && modalError.message
                      ? modalError.message
                      : "Verification dialog failed to open. Please try again.",
                }),
              );
            }
          });
        } finally {
          setReverificationModalOpen(false);
        }

        // Verified now — retry once. A second refusal is a real failure.
        return action();
      }
    },
    [clerk],
  );
}

/** True when the person closed the verification modal instead of completing it. */
export function isReverificationCancelled(error: unknown): boolean {
  return error instanceof ReverificationCancelledError;
}
