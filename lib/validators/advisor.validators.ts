import { z } from "zod";

export const ADVISOR_ROLES = ["LEGAL_ADVISOR", "EXECUTOR"] as const;
export const ADVISOR_SECTION_KEYS = [
  "general",
  "personal-details",
  "family-information",
  "beneficiaries",
  "special-wishes",
  "document-attachments",
] as const;

export const createAdvisorReviewBodySchema = z.object({
  advisorName: z.string().trim().min(2, "Enter the advisor or executor name.").max(120),
  advisorEmail: z.email("Enter a valid email address."),
  advisorRole: z.enum(ADVISOR_ROLES).default("LEGAL_ADVISOR"),
  legacyPlanId: z.uuid("Unknown plan.").optional(),
  expiresInDays: z.number().int().min(1).max(30).default(14),
});

export const advisorReviewIdParamSchema = z.object({
  id: z.uuid("Unknown advisor review."),
});

export const advisorCommentIdParamSchema = z.object({
  commentId: z.uuid("Unknown comment."),
});

export const resolveAdvisorCommentBodySchema = z.object({
  resolved: z.boolean(),
});

export const advisorExchangeBodySchema = z.object({
  token: z.string().trim().min(16, "Invalid review link.").max(256),
});

export const createAdvisorCommentBodySchema = z.object({
  sectionKey: z.enum(ADVISOR_SECTION_KEYS).default("general"),
  body: z
    .string()
    .trim()
    .min(2, "Enter a feedback note.")
    .max(2_000, "Keep feedback under 2,000 characters."),
});

export type CreateAdvisorReviewBody = z.infer<typeof createAdvisorReviewBodySchema>;
export type ResolveAdvisorCommentBody = z.infer<typeof resolveAdvisorCommentBodySchema>;
export type AdvisorExchangeBody = z.infer<typeof advisorExchangeBodySchema>;
export type CreateAdvisorCommentBody = z.infer<typeof createAdvisorCommentBodySchema>;
