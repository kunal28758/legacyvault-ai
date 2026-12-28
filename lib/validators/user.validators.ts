import { z } from "zod";

import { ACCOUNT_DELETION_GRACE_DAYS, DELETE_NOW_PHRASE } from "@/lib/client/user-constants";
import { lifeEventsSchema } from "@/lib/validators/life-event.validators";
import {
  digitalWishesSchema,
  emergencyPacketSchema,
  reviewScheduleSchema,
} from "@/lib/validators/legacy-tools.validators";

export { ACCOUNT_DELETION_GRACE_DAYS, DELETE_NOW_PHRASE };

/**
 * User profile schemas (task T034).
 *
 * Password, email and name are *not* here: Clerk owns those and enforces the
 * policy from the T195 checklist (FR-A002). This file covers only app-owned
 * profile data.
 */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter a valid date");

export const addressSchema = z.object({
  line1: z.string().trim().max(200).optional(),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().max(80).optional(),
});

export const familyInfoSchema = z.object({
  maritalStatus: z.enum(["single", "married", "partnered", "divorced", "widowed"]).optional(),
  spouseName: z.string().trim().max(120).optional(),
  children: z
    .array(z.object({ name: z.string().trim().min(1).max(120), dateOfBirth: isoDate.optional() }))
    .max(20)
    .optional(),
  dependents: z.string().trim().max(600).optional(),
});

export const updateProfileSchema = z
  .object({
    dateOfBirth: isoDate.nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    alternateEmail: z.email("Enter a valid email address").nullable().optional(),
    address: addressSchema.nullable().optional(),
    familyInfo: familyInfoSchema.nullable().optional(),
  })
  .strict();

/** Idle sign-out choices (FR-B006); `null` disables it. */
export const securityPreferencesSchema = z
  .object({
    idleTimeoutMinutes: z
      .union([z.literal(15), z.literal(30), z.literal(60), z.literal(240), z.null()])
      .optional(),
    loginNotifications: z.boolean().optional(),
    securityReviewReminder: z.boolean().optional(),
  })
  .strict();

export const notificationPreferencesSchema = z
  .object({
    email: z.boolean().optional(),
    securityAlerts: z.boolean().optional(),
    checkInReminders: z.boolean().optional(),
    productUpdates: z.boolean().optional(),
  })
  .strict();

function isPrivateOrSpecialIpv4(a: number, b: number, c: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const nums = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

function expandIpv6(raw: string): number[] | null {
  const addr = raw.split("%")[0]!.toLowerCase();
  const halves = addr.split("::");
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4(token);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(parseInt(token, 16));
      }
    }
    return out;
  };

  const left = parseSide(halves[0]!);
  if (!left) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const right = parseSide(halves[1]!);
  if (!right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/** Returns true for loopback, private, link-local, multicast, transition, or reserved IPs. */
export function isPrivateOrSpecialIp(address: string): boolean {
  const cleaned = address
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const v4 = parseIpv4(cleaned);
  if (v4) return isPrivateOrSpecialIpv4(v4[0], v4[1], v4[2]);
  if (cleaned.includes(":")) {
    const h = expandIpv6(cleaned);
    if (!h) return true;
    const allZeroPrefix5 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
    if (allZeroPrefix5 && h[5] === 0) return true; // ::, ::1, deprecated ::/96 IPv4-compatible
    if (allZeroPrefix5 && h[5] === 0xffff) return true; // ::ffff:0:0/96 IPv4-mapped
    if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0)
      return true; // 64:ff9b::/96 NAT64
    if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 1) return true; // 64:ff9b:1::/48 NAT64
    if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true; // 100::/64 discard
    if (h[0] === 0x2001 && (h[1] === 0 || h[1] === 0x0db8)) return true; // Teredo & docs
    if (h[0] === 0x2002) return true; // 6to4
    if ((h[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((h[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((h[0]! & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

/** Validates that a webhook URL targets a public HTTPS host (SSRF defense). */
export function isSafePublicHttpsUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const rawHost = parsed.hostname.toLowerCase();
  const host = (
    rawHost.startsWith("[") && rawHost.endsWith("]") ? rawHost.slice(1, -1) : rawHost
  ).replace(/\.$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return false;
  }
  if (host.includes(":") || parseIpv4(host) !== null) {
    return !isPrivateOrSpecialIp(host);
  }
  return true;
}

export const reminderChannelsSchema = z
  .object({
    webhookUrl: z
      .union([
        z
          .url("Enter a valid HTTPS webhook URL.")
          .refine(isSafePublicHttpsUrl, "Webhook URL must target a public HTTPS host."),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    smsEnabled: z.boolean().optional(),
    whatsappEnabled: z.boolean().optional(),
    phone: z
      .union([
        z
          .string()
          .trim()
          .regex(/^\+[1-9]\d{6,14}$/, "Use international E.164 format, e.g. +919876543210"),
        z.literal(""),
        z.null(),
      ])
      .optional(),
  })
  .strict();

export const preferencesSchema = z
  .object({
    currency: z.string().trim().length(3).optional(),
    dateFormat: z.enum(["DD MMM YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]).optional(),
    theme: z.enum(["dark", "light"]).optional(),
    compactSidebar: z.boolean().optional(),
    /** Owner-recorded life events (see lib/legacy-plan/life-events). */
    lifeEvents: lifeEventsSchema.optional(),
    /** Intelligence findings the owner reviewed and set aside (see lib/client/intelligence). */
    dismissedFindings: z
      .array(z.string().regex(/^[A-Z][A-Z0-9-]{2,23}:[a-z0-9,-]{1,400}$/))
      .max(200)
      .optional(),
    /** Secondary backup reminder channels for DMS & critical security alerts. */
    reminderChannels: reminderChannelsSchema.optional(),
    /** Non-secret family emergency instructions ("First 48 hours" ICE packet). */
    emergencyPacket: emergencyPacketSchema.optional(),
    /** Digital account closure & memorialization wishes (no passwords). */
    digitalWishes: digitalWishesSchema.optional(),
    /** Periodic legacy review cadence and last completion timestamp. */
    reviewSchedule: reviewScheduleSchema.optional(),
  })
  .strict();

export const updatePreferencesSchema = z
  .object({
    preferences: preferencesSchema.optional(),
    notificationPreferences: notificationPreferencesSchema.optional(),
    securityPreferences: securityPreferencesSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one preference group");

/** Deletion is confirmed explicitly, and acknowledged in the dialog (FR-B011). */
export const deleteAccountSchema = z.object({
  confirmed: z.literal(true, { error: "Confirm this deletion to continue." }),
});

export const deleteAccountNowSchema = z
  .object({
    confirmation: z.literal(DELETE_NOW_PHRASE, {
      error: `Type ${DELETE_NOW_PHRASE} to confirm.`,
    }),
  })
  .strict();

/** `GET /users/me/export?format=` — JSON stays the default for API callers. */
export const exportQuerySchema = z
  .object({ format: z.enum(["json", "xlsx", "csv"]).default("json") })
  .strict();

export type DeleteAccountBody = z.infer<typeof deleteAccountSchema>;
export type DeleteAccountNowBody = z.infer<typeof deleteAccountNowSchema>;
export type ExportQuery = z.infer<typeof exportQuerySchema>;
export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;
export type UpdatePreferencesBody = z.infer<typeof updatePreferencesSchema>;
