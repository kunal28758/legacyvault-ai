import { describe, expect, it } from "vitest";

import {
  buildCoverageMatrix,
  buildLegacyReviewIcs,
  computeEstateBreakdown,
  computeReviewStatus,
  readDigitalWishes,
  readEmergencyPacket,
  readReviewSchedule,
} from "@/lib/client/legacy-tools";
import { preferencesSchema } from "@/lib/validators/user.validators";
import type { AssetWithAssignments } from "@/lib/types/asset";
import type { BeneficiaryWithRoles } from "@/lib/types/beneficiary";
import type { DocumentSummary } from "@/lib/types/document";
import type { VideoMessage } from "@/lib/types/video";

function makeAsset(
  overrides: Partial<AssetWithAssignments> & {
    id: string;
    name: string;
    kind: "FINANCIAL_ASSET" | "PHYSICAL_ASSET" | "DIGITAL_ASSET";
    estimatedValue?: number | null;
    currency?: string;
  },
): AssetWithAssignments {
  const baseAsset =
    overrides.kind === "FINANCIAL_ASSET"
      ? {
          id: overrides.id,
          name: overrides.name,
          kind: "FINANCIAL_ASSET" as const,
          category: "BANK_ACCOUNT" as const,
          institution: "HDFC Bank",
          hasAccountNumber: true,
          hasPolicyNumber: false,
        }
      : overrides.kind === "PHYSICAL_ASSET"
        ? {
            id: overrides.id,
            name: overrides.name,
            kind: "PHYSICAL_ASSET" as const,
            category: "REAL_ESTATE" as const,
            description: null,
            location: "Home",
            ownershipDetails: null,
          }
        : {
            id: overrides.id,
            name: overrides.name,
            kind: "DIGITAL_ASSET" as const,
            category: "DOMAIN" as const,
            platform: "Namecheap",
            username: null,
            hasCredentials: false,
            hasRecoveryInfo: false,
          };

  return {
    asset: {
      ...baseAsset,
      estimatedValue: overrides.estimatedValue ?? null,
      currency: overrides.currency ?? "INR",
      notes: null,
      profile: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    assignments: overrides.assignments ?? [],
    allocatedPercentage: overrides.allocatedPercentage ?? 0,
    remainingPercentage: overrides.remainingPercentage ?? 100,
  };
}

const BEN_A: BeneficiaryWithRoles = {
  id: "ben-a",
  name: "Aarav Mehta",
  relationship: "Spouse",
  email: "aarav@example.com",
  phone: null,
  status: "ACTIVE",
  invitedAt: null,
  activatedAt: null,
  notes: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  roles: {
    assignmentCount: 2,
    isTrustedContact: true,
    isEmergencyContact: true,
    averageAllocation: 80,
  },
};

describe("legacy-tools validators", () => {
  it("accepts valid emergencyPacket, digitalWishes, and reviewSchedule in preferencesSchema", () => {
    const parsed = preferencesSchema.safeParse({
      emergencyPacket: {
        firstStepsNote: "Call spouse first",
        documentLocationsNote: "Blue folder in locker",
        updatedAt: "2026-12-22T12:00:00.000Z",
      },
      digitalWishes: [
        {
          id: "w-1",
          platform: "Google / Gmail",
          action: "TRANSFER",
          delegateName: "Aarav Mehta",
          note: "Inactive Account Manager set",
          done: true,
        },
      ],
      reviewSchedule: {
        cadenceMonths: 6,
        lastReviewedAt: "2026-10-01T00:00:00.000Z",
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid review cadence and unknown keys under strict mode", () => {
    expect(
      preferencesSchema.safeParse({
        reviewSchedule: { cadenceMonths: 4, lastReviewedAt: null },
      }).success,
    ).toBe(false);
    expect(
      preferencesSchema.safeParse({
        emergencyPacket: { password: "secret" },
      }).success,
    ).toBe(false);
    expect(
      preferencesSchema.safeParse({
        digitalWishes: [{ id: "1", platform: "X", action: "HACK", done: false }],
      }).success,
    ).toBe(false);
  });
});

describe("legacy-tools readers", () => {
  it("safely falls back when preferences are missing or malformed", () => {
    expect(readEmergencyPacket(null).firstStepsNote).toBe("");
    expect(readDigitalWishes({ digitalWishes: [{ bad: true }] })).toEqual([]);
    expect(readReviewSchedule({ reviewSchedule: { cadenceMonths: 99 } })).toEqual({
      cadenceMonths: 12,
      lastReviewedAt: null,
    });
  });
});

describe("review scheduler & ICS export", () => {
  const now = Date.parse("2026-12-22T00:00:00.000Z");

  it("computes UNSCHEDULED, ON_TRACK, DUE_SOON, and OVERDUE states", () => {
    expect(computeReviewStatus({ cadenceMonths: 12, lastReviewedAt: null }, now).kind).toBe(
      "UNSCHEDULED",
    );
    expect(
      computeReviewStatus({ cadenceMonths: 6, lastReviewedAt: "2026-10-01T00:00:00.000Z" }, now)
        .kind,
    ).toBe("ON_TRACK");
    expect(
      computeReviewStatus({ cadenceMonths: 3, lastReviewedAt: "2026-10-05T00:00:00.000Z" }, now)
        .kind,
    ).toBe("DUE_SOON");
    expect(
      computeReviewStatus({ cadenceMonths: 3, lastReviewedAt: "2026-01-01T00:00:00.000Z" }, now)
        .kind,
    ).toBe("OVERDUE");
  });

  it("generates a valid RFC 5545 .ics calendar with two review events", () => {
    const ics = buildLegacyReviewIcs(
      { cadenceMonths: 6, lastReviewedAt: "2026-12-01T00:00:00.000Z" },
      now,
    );
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("6-month Legacy Plan Review");
    expect(ics).toContain("END:VCALENDAR");
  });
});

describe("computeEstateBreakdown & buildCoverageMatrix", () => {
  const assets: AssetWithAssignments[] = [
    makeAsset({
      id: "a1",
      name: "Primary Savings",
      kind: "FINANCIAL_ASSET",
      estimatedValue: 600000,
      currency: "INR",
      assignments: [
        {
          id: "as1",
          beneficiaryId: "ben-a",
          beneficiaryName: "Aarav Mehta",
          allocationPercentage: 60,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      allocatedPercentage: 60,
      remainingPercentage: 40,
    }),
    makeAsset({
      id: "a2",
      name: "Home Apartment",
      kind: "PHYSICAL_ASSET",
      estimatedValue: 400000,
      currency: "INR",
    }),
    makeAsset({
      id: "a3",
      name: "Domain Portfolio",
      kind: "DIGITAL_ASSET",
      estimatedValue: 500,
      currency: "USD",
      assignments: [
        {
          id: "as2",
          beneficiaryId: "ben-a",
          beneficiaryName: "Aarav Mehta",
          allocationPercentage: 100,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      allocatedPercentage: 100,
      remainingPercentage: 0,
    }),
  ];

  const videos: VideoMessage[] = [
    {
      id: "v1",
      title: "Letter to Family",
      description: null,
      mimeType: "video/webm",
      sizeBytes: 1024,
      deliveryCondition: "DEAD_MAN_SWITCH",
      assignments: [
        {
          id: "va1",
          beneficiaryId: "ben-a",
          beneficiaryName: "Aarav Mehta",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const docs: DocumentSummary[] = [
    {
      id: "d1",
      name: "Insurance Policy.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      folderId: null,
      versionCount: 1,
      shareCount: 1,
      attachments: [],
      currentVersionId: "ver1",
      profile: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "d2",
      name: "Passport Scan.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      folderId: null,
      versionCount: 1,
      shareCount: 0,
      attachments: [],
      currentVersionId: "ver2",
      profile: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  it("separates currencies and flags unassigned + allocation mismatches", () => {
    const result = computeEstateBreakdown(assets);
    expect(result.totalCount).toBe(3);
    expect(result.assignedCount).toBe(2);
    expect(result.unassignedCount).toBe(1);
    expect(result.assignedPct).toBe(67);
    expect(result.mismatchCount).toBe(1);
    expect(result.mismatchAssetIds).toEqual(["a1"]);
    expect(result.currencies).toHaveLength(2);
    expect(result.currencies[0].currency).toBe("INR");
    expect(result.currencies[0].byKind.FINANCIAL_ASSET.share).toBe(60);
    expect(result.currencies[0].byKind.PHYSICAL_ASSET.share).toBe(40);
  });

  it("orders unassigned and mismatch rows first and tracks private documents honestly", () => {
    const matrix = buildCoverageMatrix(assets, videos, docs, [BEN_A]);
    expect(matrix.rows.map((r) => r.name)).toEqual([
      "Home Apartment",
      "Primary Savings",
      "Domain Portfolio",
      "Letter to Family",
    ]);
    expect(matrix.unassignedCount).toBe(1);
    expect(matrix.mismatchCount).toBe(1);
    expect(matrix.rows[1].cells["ben-a"]).toBe("60%");
    expect(matrix.rows[3].cells["ben-a"]).toBe("Assigned");
    expect(matrix.sharedDocumentCount).toBe(1);
    expect(matrix.unsharedDocuments).toEqual([{ id: "d2", name: "Passport Scan.pdf" }]);
  });
});
