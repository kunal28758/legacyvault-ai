import { z } from "zod";

/**
 * AI Will Generator schemas (FR-M001–M014, ADR-008, ADR-016).
 */
export const willConfidenceSchema = z.enum(["high", "medium", "low"]);

export const willDraftSectionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  heading: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(6_000),
  confidence: willConfidenceSchema,
  notes: z.string().trim().max(500).optional().default(""),
});

export const willSuggestedClauseSchema = z.object({
  title: z.string().trim().min(1).max(160),
  rationale: z.string().trim().min(1).max(600),
  clauseText: z.string().trim().min(1).max(2_000),
});

export const willConsistencyItemSchema = z.object({
  status: z.enum(["ok", "warning"]),
  message: z.string().trim().min(1).max(400),
});

/** Structured output expected from the AI provider (`generateStructured`). */
export const willDraftOutputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  jurisdictionNote: z.string().trim().min(1).max(500),
  preamble: z.string().trim().min(1).max(2_500),
  sections: z.array(willDraftSectionSchema).min(1).max(12),
  suggestedClauses: z.array(willSuggestedClauseSchema).max(6).default([]),
  missingInformation: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
  consistencyChecks: z.array(willConsistencyItemSchema).max(12).default([]),
});

export const createWillDraftBodySchema = z.object({
  input: z
    .string()
    .trim()
    .max(5_000, "Keep natural-language instructions under 5,000 characters.")
    .optional()
    .default(""),
  instructions: z.string().trim().max(1_500).optional().default(""),
  jurisdiction: z.string().trim().max(120).optional().default(""),
});

export const updateWillDraftBodySchema = z.object({
  title: z.string().trim().min(1, "Enter a draft title.").max(160),
  preamble: z.string().trim().min(1, "Enter a preamble.").max(2_500),
  sections: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        heading: z.string().trim().min(1, "Each section needs a heading.").max(160),
        body: z.string().trim().min(1, "Section content cannot be empty.").max(6_000),
        confidence: willConfidenceSchema.optional().default("medium"),
        notes: z.string().trim().max(500).optional().default(""),
      }),
    )
    .min(1, "Include at least one section.")
    .max(12),
});

export const regenerateWillDraftBodySchema = z.object({
  instructions: z.string().trim().max(1_500).optional().default(""),
  jurisdiction: z.string().trim().max(120).optional().default(""),
});

export const confirmWillDraftBodySchema = z.object({
  confirmed: z.literal(true, { error: "Confirm that you have reviewed this draft." }),
  versionId: z.uuid("Unknown version."),
});

export const willDraftIdParamSchema = z.object({
  draftId: z.uuid("Unknown will draft."),
});

export type WillDraftOutput = z.infer<typeof willDraftOutputSchema>;
export type CreateWillDraftBody = z.infer<typeof createWillDraftBodySchema>;
export type UpdateWillDraftBody = z.infer<typeof updateWillDraftBodySchema>;
export type RegenerateWillDraftBody = z.infer<typeof regenerateWillDraftBodySchema>;
export type ConfirmWillDraftBody = z.infer<typeof confirmWillDraftBodySchema>;
