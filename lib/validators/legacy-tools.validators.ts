import { z } from "zod";

/**
 * Schemas for owner-managed planning tools stored inside `users.preferences`
 * (the owner's existing writable JSON column — zero destructive migrations).
 * All fields hold strictly non-secret coordination metadata (names, notes,
 * wishes, dates), never credentials, PINs, OTPs, or recovery phrases.
 */
export const DIGITAL_WISH_ACTIONS = ["DELETE", "MEMORIALIZE", "TRANSFER", "ARCHIVE"] as const;
export const REVIEW_CADENCES = [3, 6, 12] as const;

const isoTimestamp = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter a valid date/time");

export const emergencyPacketSchema = z
  .object({
    firstStepsNote: z.string().trim().max(1500).optional(),
    keyContactsNote: z.string().trim().max(1000).optional(),
    documentLocationsNote: z.string().trim().max(1200).optional(),
    executorNote: z.string().trim().max(1000).optional(),
    updatedAt: isoTimestamp.optional(),
  })
  .strict();

export const digitalWishSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    platform: z.string().trim().min(1, "Enter a platform or service name").max(80),
    action: z.enum(DIGITAL_WISH_ACTIONS),
    delegateName: z.string().trim().max(100).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    done: z.boolean(),
  })
  .strict();

export const digitalWishesSchema = z.array(digitalWishSchema).max(60);

export const reviewScheduleSchema = z
  .object({
    cadenceMonths: z.union([z.literal(3), z.literal(6), z.literal(12)]),
    lastReviewedAt: isoTimestamp.nullable(),
  })
  .strict();

export type EmergencyPacketInput = z.infer<typeof emergencyPacketSchema>;
export type DigitalWishInput = z.infer<typeof digitalWishSchema>;
export type ReviewScheduleInput = z.infer<typeof reviewScheduleSchema>;
