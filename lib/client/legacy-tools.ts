import { buildIcsCalendar } from "@/lib/client/calendar";
import type { AssetKind, AssetWithAssignments } from "@/lib/types/asset";
import type { BeneficiaryWithRoles } from "@/lib/types/beneficiary";
import type { DocumentSummary } from "@/lib/types/document";
import type { VideoMessage } from "@/lib/types/video";

/**
 * Pure client-side readers, presets, and analytics for the four owner-facing
 * planning tools: Emergency Packet, Digital Memorialization Playbook, Legacy
 * Review Scheduler, Estate Breakdown, and Beneficiary Coverage Matrix.
 *
 * Kept free of Zod so the browser bundle stays small; server-side writes are
 * validated strictly by `lib/validators/legacy-tools.validators.ts`.
 */
export const DIGITAL_WISH_ACTIONS = ["DELETE", "MEMORIALIZE", "TRANSFER", "ARCHIVE"] as const;
export type DigitalWishAction = (typeof DIGITAL_WISH_ACTIONS)[number];

export const DIGITAL_ACTION_LABELS: Record<DigitalWishAction, string> = {
  DELETE: "Delete account",
  MEMORIALIZE: "Memorialize",
  TRANSFER: "Transfer access",
  ARCHIVE: "Download archive",
};

export const DIGITAL_ACTION_DESCRIPTIONS: Record<DigitalWishAction, string> = {
  DELETE: "Ask the platform to permanently close this account.",
  MEMORIALIZE: "Preserve as a tribute profile for family and friends.",
  TRANSFER: "Use the platform's legacy contact or executor process.",
  ARCHIVE: "Download important photos, files, or messages before closing.",
};

export interface DigitalPlatformPreset {
  platform: string;
  defaultAction: DigitalWishAction;
  hint: string;
}

export const DIGITAL_PLATFORM_PRESETS: DigitalPlatformPreset[] = [
  {
    platform: "Google / Gmail",
    defaultAction: "TRANSFER",
    hint: "Configure Google Inactive Account Manager separately.",
  },
  {
    platform: "Apple ID / iCloud",
    defaultAction: "TRANSFER",
    hint: "Set an Apple Legacy Contact in iOS/macOS settings.",
  },
  {
    platform: "Microsoft / Outlook",
    defaultAction: "ARCHIVE",
    hint: "Archive OneDrive files and close account through Microsoft.",
  },
  {
    platform: "Instagram",
    defaultAction: "MEMORIALIZE",
    hint: "Meta supports memorialization or removal with proof.",
  },
  {
    platform: "Facebook",
    defaultAction: "MEMORIALIZE",
    hint: "You can assign a Meta Legacy Contact in account settings.",
  },
  {
    platform: "LinkedIn",
    defaultAction: "DELETE",
    hint: "Request memorialization or closure via LinkedIn support.",
  },
  {
    platform: "GitHub",
    defaultAction: "TRANSFER",
    hint: "Set a successor in GitHub account settings for repos.",
  },
  {
    platform: "WhatsApp",
    defaultAction: "DELETE",
    hint: "Inactive accounts are recycled; export key chats first.",
  },
  {
    platform: "X / Twitter",
    defaultAction: "DELETE",
    hint: "Authorized family member can request deactivation.",
  },
  {
    platform: "Cloud Storage",
    defaultAction: "ARCHIVE",
    hint: "Export family photos and documents to trusted storage.",
  },
  {
    platform: "Domain / Hosting",
    defaultAction: "TRANSFER",
    hint: "Note registrar name only — never paste passwords.",
  },
  {
    platform: "Crypto Wallet",
    defaultAction: "TRANSFER",
    hint: "Note hardware wallet location only — never seed phrases.",
  },
];

export interface EmergencyPacketNotes {
  firstStepsNote: string;
  keyContactsNote: string;
  documentLocationsNote: string;
  executorNote: string;
  updatedAt: string | null;
}

export interface DigitalWish {
  id: string;
  platform: string;
  action: DigitalWishAction;
  delegateName: string | null;
  note: string | null;
  done: boolean;
}

export type ReviewCadenceMonths = 3 | 6 | 12;

export interface ReviewSchedule {
  cadenceMonths: ReviewCadenceMonths;
  lastReviewedAt: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const asString = (value: unknown): string => (typeof value === "string" ? value : "");

export function readEmergencyPacket(preferences: unknown): EmergencyPacketNotes {
  const raw =
    isRecord(preferences) && isRecord(preferences.emergencyPacket)
      ? preferences.emergencyPacket
      : {};
  return {
    firstStepsNote: asString(raw.firstStepsNote),
    keyContactsNote: asString(raw.keyContactsNote),
    documentLocationsNote: asString(raw.documentLocationsNote),
    executorNote: asString(raw.executorNote),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
  };
}

function isDigitalWish(value: unknown): value is DigitalWish {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.platform === "string" &&
    (DIGITAL_WISH_ACTIONS as readonly string[]).includes(value.action as string) &&
    (value.delegateName === null ||
      value.delegateName === undefined ||
      typeof value.delegateName === "string") &&
    (value.note === null || value.note === undefined || typeof value.note === "string") &&
    typeof value.done === "boolean"
  );
}

export function readDigitalWishes(preferences: unknown): DigitalWish[] {
  if (!isRecord(preferences) || !Array.isArray(preferences.digitalWishes)) return [];
  return preferences.digitalWishes.filter(isDigitalWish).map((item) => ({
    ...item,
    delegateName: item.delegateName ?? null,
    note: item.note ?? null,
  }));
}

export function readReviewSchedule(preferences: unknown): ReviewSchedule {
  const raw =
    isRecord(preferences) && isRecord(preferences.reviewSchedule) ? preferences.reviewSchedule : {};
  const cadence = raw.cadenceMonths;
  const cadenceMonths: ReviewCadenceMonths =
    cadence === 3 || cadence === 6 || cadence === 12 ? cadence : 12;
  const lastReviewedAt =
    typeof raw.lastReviewedAt === "string" && !Number.isNaN(Date.parse(raw.lastReviewedAt))
      ? raw.lastReviewedAt
      : null;
  return { cadenceMonths, lastReviewedAt };
}

export type ReviewStatusKind = "UNSCHEDULED" | "ON_TRACK" | "DUE_SOON" | "OVERDUE";

export interface ReviewStatus {
  kind: ReviewStatusKind;
  nextDueMs: number | null;
  daysRemaining: number | null;
}

const DAY_MS = 86_400_000;

function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getTime());
  const targetDay = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(targetDay, lastDay));
  return next;
}

export function computeReviewStatus(schedule: ReviewSchedule, nowMs: number): ReviewStatus {
  if (!schedule.lastReviewedAt) {
    return { kind: "UNSCHEDULED", nextDueMs: null, daysRemaining: null };
  }
  const lastMs = Date.parse(schedule.lastReviewedAt);
  if (Number.isNaN(lastMs)) {
    return { kind: "UNSCHEDULED", nextDueMs: null, daysRemaining: null };
  }
  const nextDueMs = addMonths(new Date(lastMs), schedule.cadenceMonths).getTime();
  const daysRemaining = Math.ceil((nextDueMs - nowMs) / DAY_MS);
  if (daysRemaining < 0) return { kind: "OVERDUE", nextDueMs, daysRemaining };
  if (daysRemaining <= 30) return { kind: "DUE_SOON", nextDueMs, daysRemaining };
  return { kind: "ON_TRACK", nextDueMs, daysRemaining };
}

/** Builds an RFC 5545 `.ics` file for the next two periodic legacy reviews. */
export function buildLegacyReviewIcs(schedule: ReviewSchedule, nowMs = Date.now()): string {
  const base = schedule.lastReviewedAt ? new Date(schedule.lastReviewedAt) : new Date(nowMs);
  const firstDue = addMonths(base, schedule.cadenceMonths);
  const secondDue = addMonths(firstDue, schedule.cadenceMonths);
  const label = `${schedule.cadenceMonths}-month`;

  return buildIcsCalendar("LegacyVault Legacy Review", [
    {
      uid: `legacyvault-review-1-${schedule.cadenceMonths}m@legacyvault.ai`,
      title: `LegacyVault: ${label} Legacy Plan Review`,
      description:
        "Review your beneficiaries, asset assignments, digital wishes, and emergency contacts in LegacyVault AI, then click 'Mark reviewed today'.",
      startIso: firstDue.toISOString(),
      durationMinutes: 45,
      reminderMinutesBefore: [10080, 1440],
    },
    {
      uid: `legacyvault-review-2-${schedule.cadenceMonths}m@legacyvault.ai`,
      title: `LegacyVault: Next ${label} Legacy Plan Review`,
      description:
        "Recurring checkup reminder to keep your will, vault documents, and access rules up to date.",
      startIso: secondDue.toISOString(),
      durationMinutes: 45,
      reminderMinutesBefore: [10080, 1440],
    },
  ]);
}

export interface CurrencyKindSplit {
  currency: string;
  totalValue: number;
  byKind: Record<AssetKind, { value: number; share: number }>;
}

export interface EstateBreakdown {
  totalCount: number;
  assignedCount: number;
  unassignedCount: number;
  assignedPct: number;
  mismatchCount: number;
  mismatchAssetIds: string[];
  currencies: CurrencyKindSplit[];
  byKindCount: Record<AssetKind, number>;
}

const ASSET_KINDS: AssetKind[] = ["FINANCIAL_ASSET", "PHYSICAL_ASSET", "DIGITAL_ASSET"];

/** Computes proportional asset value splits and beneficiary allocation health. */
export function computeEstateBreakdown(items: AssetWithAssignments[]): EstateBreakdown {
  const byKindCount: Record<AssetKind, number> = {
    FINANCIAL_ASSET: 0,
    PHYSICAL_ASSET: 0,
    DIGITAL_ASSET: 0,
  };
  const currencyMap = new Map<string, Record<AssetKind, number>>();
  const mismatchAssetIds: string[] = [];
  let assignedCount = 0;

  for (const item of items) {
    byKindCount[item.asset.kind] += 1;
    if (item.assignments.length > 0) {
      assignedCount += 1;
    }
    const hasPercentage = item.assignments.some((a) => a.allocationPercentage !== null);
    if (hasPercentage && Math.abs(item.allocatedPercentage - 100) > 0.01) {
      mismatchAssetIds.push(item.asset.id);
    }
    const value = item.asset.estimatedValue;
    if (typeof value === "number" && value > 0) {
      const code = item.asset.currency.toUpperCase();
      const bucket = currencyMap.get(code) ?? {
        FINANCIAL_ASSET: 0,
        PHYSICAL_ASSET: 0,
        DIGITAL_ASSET: 0,
      };
      bucket[item.asset.kind] += value;
      currencyMap.set(code, bucket);
    }
  }

  const currencies: CurrencyKindSplit[] = [...currencyMap.entries()]
    .map(([currency, raw]) => {
      const totalValue = ASSET_KINDS.reduce((sum, k) => sum + raw[k], 0);
      return {
        currency,
        totalValue,
        byKind: {
          FINANCIAL_ASSET: {
            value: raw.FINANCIAL_ASSET,
            share: totalValue > 0 ? Math.round((raw.FINANCIAL_ASSET / totalValue) * 100) : 0,
          },
          PHYSICAL_ASSET: {
            value: raw.PHYSICAL_ASSET,
            share: totalValue > 0 ? Math.round((raw.PHYSICAL_ASSET / totalValue) * 100) : 0,
          },
          DIGITAL_ASSET: {
            value: raw.DIGITAL_ASSET,
            share: totalValue > 0 ? Math.round((raw.DIGITAL_ASSET / totalValue) * 100) : 0,
          },
        },
      };
    })
    .sort((a, b) => b.totalValue - a.totalValue);

  const totalCount = items.length;
  const unassignedCount = totalCount - assignedCount;
  const assignedPct = totalCount > 0 ? Math.round((assignedCount / totalCount) * 100) : 0;

  return {
    totalCount,
    assignedCount,
    unassignedCount,
    assignedPct,
    mismatchCount: mismatchAssetIds.length,
    mismatchAssetIds,
    currencies,
    byKindCount,
  };
}

export type CoverageRowKind = "FINANCIAL_ASSET" | "PHYSICAL_ASSET" | "DIGITAL_ASSET" | "VIDEO";

export interface CoverageRow {
  key: string;
  kind: CoverageRowKind;
  name: string;
  href: string;
  assignedCount: number;
  allocationMismatch: boolean;
  /** Beneficiary ID -> percentage label (e.g. "50%") or "Assigned". */
  cells: Record<string, string>;
}

export interface CoverageMatrixData {
  rows: CoverageRow[];
  assignedCount: number;
  unassignedCount: number;
  mismatchCount: number;
  sharedDocumentCount: number;
  unsharedDocuments: { id: string; name: string }[];
}

export function buildCoverageMatrix(
  assets: AssetWithAssignments[],
  videos: VideoMessage[],
  documents: DocumentSummary[],
  beneficiaries: BeneficiaryWithRoles[],
): CoverageMatrixData {
  const validBeneficiaries = new Set(beneficiaries.map((b) => b.id));
  const rows: CoverageRow[] = [];

  for (const item of assets) {
    const slug =
      item.asset.kind === "FINANCIAL_ASSET"
        ? "financial"
        : item.asset.kind === "PHYSICAL_ASSET"
          ? "physical"
          : "digital";
    const cells: Record<string, string> = {};
    for (const a of item.assignments) {
      if (!validBeneficiaries.has(a.beneficiaryId)) continue;
      cells[a.beneficiaryId] =
        a.allocationPercentage !== null ? `${a.allocationPercentage}%` : "Assigned";
    }
    const hasPct = item.assignments.some((a) => a.allocationPercentage !== null);
    rows.push({
      key: `asset:${item.asset.id}`,
      kind: item.asset.kind,
      name: item.asset.name,
      href: `/assets/${slug}/${item.asset.id}`,
      assignedCount: item.assignments.length,
      allocationMismatch: hasPct && Math.abs(item.allocatedPercentage - 100) > 0.01,
      cells,
    });
  }

  for (const video of videos) {
    const cells: Record<string, string> = {};
    for (const a of video.assignments) {
      if (!validBeneficiaries.has(a.beneficiaryId)) continue;
      cells[a.beneficiaryId] = "Assigned";
    }
    rows.push({
      key: `video:${video.id}`,
      kind: "VIDEO",
      name: video.title,
      href: "/video-legacy",
      assignedCount: video.assignments.length,
      allocationMismatch: false,
      cells,
    });
  }

  // Sort unassigned and mismatch items first so gaps stand out immediately.
  rows.sort((a, b) => {
    const scoreA = a.assignedCount === 0 ? 0 : a.allocationMismatch ? 1 : 2;
    const scoreB = b.assignedCount === 0 ? 0 : b.allocationMismatch ? 1 : 2;
    if (scoreA !== scoreB) return scoreA - scoreB;
    return a.name.localeCompare(b.name);
  });

  const assignedCount = rows.filter((r) => r.assignedCount > 0).length;
  const unassignedCount = rows.length - assignedCount;
  const mismatchCount = rows.filter((r) => r.allocationMismatch).length;
  const sharedDocumentCount = documents.filter((d) => d.shareCount > 0).length;
  const unsharedDocuments = documents
    .filter((d) => d.shareCount === 0)
    .map((d) => ({ id: d.id, name: d.name }));

  return {
    rows,
    assignedCount,
    unassignedCount,
    mismatchCount,
    sharedDocumentCount,
    unsharedDocuments,
  };
}
