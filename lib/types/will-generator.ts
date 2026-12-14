import type { AIProviderName } from "@/lib/types/ai";
import type { Database } from "@/lib/types/database";
import type { WillDraftOutput } from "@/lib/validators/will-generator.validators";

export type AiDraftStatus = Database["public"]["Enums"]["ai_draft_status"];

export interface WillDraftContent extends WillDraftOutput {
  jurisdiction: string | null;
  disclaimer: string;
}

export interface WillDraftVersion {
  id: string;
  draftId: string;
  versionNumber: number;
  createdBy: "AI" | "USER";
  content: WillDraftContent;
  provider: AIProviderName | null;
  model: string | null;
  promptVersion: string | null;
  createdAt: string;
}

export interface WillDraftSummary {
  id: string;
  legacyPlanId: string | null;
  status: AiDraftStatus;
  currentVersionId: string | null;
  confirmedVersionId: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
  title: string;
  versionCount: number;
}

export interface WillDraftDetail extends WillDraftSummary {
  currentVersion: WillDraftVersion | null;
  versions: WillDraftVersion[];
}
