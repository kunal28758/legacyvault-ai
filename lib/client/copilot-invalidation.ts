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
  void queryClient.invalidateQueries({ queryKey: queryKeys.activity.all() });

  switch (kind) {
    case "generate_will_draft":
    case "will_action":
      void queryClient.invalidateQueries({ queryKey: queryKeys.ai.willDrafts() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
      break;
    case "create_beneficiary":
    case "invite_beneficiary":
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
    case "dms_control":
      void queryClient.invalidateQueries({ queryKey: queryKeys.deadManSwitch.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.accessTokens.all() });
      break;
    case "create_emergency_contact":
    case "emergency_decision":
      void queryClient.invalidateQueries({ queryKey: queryKeys.emergencyAccess.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
      break;
    case "record_life_event":
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.me() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legacyPlan.all() });
      break;
    case "notifications_action":
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() });
      break;
    case "analyze_document":
    case "share_document":
      void queryClient.invalidateQueries({ queryKey: queryKeys.documents.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.accessTokens.all() });
      break;
    case "advisor_review":
      void queryClient.invalidateQueries({ queryKey: queryKeys.advisor.reviews() });
      break;
    case "assign_video":
      void queryClient.invalidateQueries({ queryKey: queryKeys.videos.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all() });
      break;
    default:
      break;
  }
}
