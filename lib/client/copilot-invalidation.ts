"use client";

import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/client/query-keys";
import type { CopilotCommandKind } from "@/lib/types/ai";

/**
 * Keeps dashboard lists, plans, and activity feeds fresh immediately after a
 * Copilot action card saves a record from either `/ai` or the global widget.
 */
export function invalidateCopilotQueries(queryClient: QueryClient, kind: CopilotCommandKind): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.ai.interactions() });

  if (kind === "generate_will_draft") {
    void queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
  } else if (kind === "create_beneficiary") {
    void queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
  } else if (kind === "create_asset") {
    void queryClient.invalidateQueries({ queryKey: queryKeys.assets.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
  } else if (kind === "dms_check_in") {
    void queryClient.invalidateQueries({ queryKey: queryKeys.deadManSwitch.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
  }
}
