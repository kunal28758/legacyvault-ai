export type AdvisorRole = "LEGAL_ADVISOR" | "EXECUTOR";

export type AdvisorSectionKey =
  | "general"
  | "personal-details"
  | "family-information"
  | "beneficiaries"
  | "special-wishes"
  | "document-attachments";

export interface AdvisorComment {
  id: string;
  reviewId: string;
  sectionKey: AdvisorSectionKey;
  authorName: string;
  body: string;
  resolved: boolean;
  createdAt: string;
}

export interface AdvisorReview {
  id: string;
  legacyPlanId: string | null;
  advisorName: string;
  advisorEmail: string;
  advisorRole: AdvisorRole;
  expiresAt: string;
  revokedAt: string | null;
  lastViewedAt: string | null;
  createdAt: string;
  comments: AdvisorComment[];
}

export interface CreateAdvisorReviewResult {
  review: AdvisorReview;
  shareUrl: string;
}

export interface AdvisorPortalView {
  review: {
    id: string;
    advisorName: string;
    advisorRole: AdvisorRole;
    ownerName: string;
    expiresAt: string;
  };
  plan: {
    id: string;
    status: string;
    version: number;
    updatedAt: string;
    finalizedAt: string | null;
    sections: {
      key: Exclude<AdvisorSectionKey, "general">;
      title: string;
      data: Record<string, unknown>;
    }[];
  } | null;
  beneficiaries: { name: string; relationship: string }[];
  documentNames: string[];
  comments: AdvisorComment[];
}
