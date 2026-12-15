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

  switch (kind) {
    case "generate_will_draft":
      void queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
      break;
    case "create_beneficiary":
      void queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
      break;
    case "create_asset":
    case "assign_beneficiary":
      void queryClient.invalidateQueries({ queryKey: queryKeys.assets.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
      break;
    case "dms_check_in":
      void queryClient.invalidateQueries({ queryKey: queryKeys.deadManSwitch.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
      break;
    case "create_emergency_contact":
      void queryClient.invalidateQueries({ queryKey: queryKeys.emergencyAccess.all() });
      break;
    case "record_life_event":
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.me() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
      break;
    case "notifications_action":
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
      break;
    case "analyze_document":
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      break;
    default:
      break;
  }
}
