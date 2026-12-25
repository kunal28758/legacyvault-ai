import { describe, expect, it } from "vitest";

import {
  countEncryptedFields,
  securityBand,
  securityChecks,
  securityScore,
} from "@/lib/client/security-checks";
import type { AssetWithAssignments } from "@/lib/types/asset";
import type { DeadManSwitch } from "@/lib/types/dms";
import type { DocumentSummary } from "@/lib/types/document";

function makeDms(overrides: Partial<DeadManSwitch> = {}): DeadManSwitch {
  return {
    id: "dms1",
    status: "ACTIVE",
    pausedAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    inactivityPeriodDays: 90,
    checkInFrequencyDays: 30,
    escalationDelayHours: 24,
    escalationSteps: 2,
    currentEscalationStep: 0,
    lastCheckInAt: "2026-12-01T00:00:00.000Z",
    nextCheckInAt: "2026-12-31T00:00:00.000Z",
    contacts: [
      {
        beneficiaryId: "b1",
        beneficiaryName: "Asha",
        notifyOrder: 1,
        status: "ACTIVE",
      },
    ],
    releaseScope: { documents: ["d1"], assets: [], videos: [], planSections: [] },
    unavailableScopeItems: 0,
    releaseHold: null,
    latestWarning: null,
    releaseAccess: [],
    events: [],
    ...overrides,
  };
}

describe("securityChecks & securityScore", () => {
  it("always sums control weights to 100", () => {
    const checks = securityChecks({
      mfaEnabled: false,
      emailVerified: false,
      alternateEmail: null,
      beneficiaryCount: 0,
      activeBeneficiaryCount: 0,
      planFinalized: false,
      deadManSwitch: null,
      emergencyContactCount: 0,
      encryptedFieldCount: 0,
    });
    expect(checks.reduce((sum, check) => sum + check.weight, 0)).toBe(100);
  });

  it("scores a brand-new account with only verified email at 10 (not 50)", () => {
    const checks = securityChecks({
      mfaEnabled: false,
      emailVerified: true,
      emailAddress: "owner@example.com",
      alternateEmail: null,
      beneficiaryCount: 0,
      activeBeneficiaryCount: 0,
      planFinalized: false,
      deadManSwitch: null,
      emergencyContactCount: 0,
      encryptedFieldCount: 0,
    });
    const emailCheck = checks.find((c) => c.id === "email");
    expect(emailCheck?.detail).toContain("owner@example.com");
    expect(emailCheck?.detail).toContain("10 of 100 pts");
    const score = securityScore(checks);
    expect(score).toBe(10);
    expect(securityBand(score, checks)).toMatchObject({ label: "At risk", tone: "danger" });
  });

  it("identifies Google OAuth verification and scores unverified email at 0", () => {
    const google = securityChecks({
      mfaEnabled: false,
      emailVerified: true,
      emailAddress: "kunal@example.com",
      emailVerificationMethod: "from_oauth_google",
      alternateEmail: null,
      beneficiaryCount: 0,
      activeBeneficiaryCount: 0,
      planFinalized: false,
      deadManSwitch: null,
      emergencyContactCount: 0,
      encryptedFieldCount: 0,
    }).find((c) => c.id === "email");
    expect(google?.detail).toBe(
      "Verified by Google (kunal@example.com) — contributes 10 of 100 pts.",
    );
    expect(google?.earned).toBe(10);

    const unverified = securityChecks({
      mfaEnabled: false,
      emailVerified: false,
      emailAddress: "kunal@example.com",
      alternateEmail: null,
      beneficiaryCount: 0,
      activeBeneficiaryCount: 0,
      planFinalized: false,
      deadManSwitch: null,
      emergencyContactCount: 0,
      encryptedFieldCount: 0,
    }).find((c) => c.id === "email");
    expect(unverified?.earned).toBe(0);
    expect(unverified?.status).toBe("attention");
  });

  it("never awards Strong while 2FA is disabled", () => {
    const checks = securityChecks({
      mfaEnabled: false,
      emailVerified: true,
      alternateEmail: "backup@example.com",
      beneficiaryCount: 1,
      activeBeneficiaryCount: 1,
      planFinalized: true,
      deadManSwitch: makeDms(),
      emergencyContactCount: 1,
      encryptedFieldCount: 2,
    });
    const score = securityScore(checks);
    expect(score).toBe(70);
    expect(securityBand(score, checks).label).toBe("Fair");
    expect(securityBand(score, checks).tone).toBe("warning");
  });

  it("gives partial credit for pending beneficiaries, draft plan, and paused DMS", () => {
    const checks = securityChecks({
      mfaEnabled: false,
      emailVerified: true,
      alternateEmail: null,
      beneficiaryCount: 1,
      activeBeneficiaryCount: 0,
      pendingBeneficiaryCount: 1,
      planFinalized: false,
      planHasDraft: true,
      deadManSwitch: makeDms({ status: "PAUSED" }),
      emergencyContactCount: 0,
      encryptedFieldCount: 0,
    });
    const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
    expect(byId.beneficiaries?.earned).toBe(4);
    expect(byId.plan?.earned).toBe(3);
    expect(byId.dms?.earned).toBe(8);
    expect(securityScore(checks)).toBe(25);
  });

  it("flags escalating DMS as urgent At risk even when other controls are on", () => {
    const checks = securityChecks({
      mfaEnabled: true,
      emailVerified: true,
      alternateEmail: "backup@example.com",
      beneficiaryCount: 1,
      activeBeneficiaryCount: 1,
      planFinalized: true,
      deadManSwitch: makeDms({ status: "ESCALATING" }),
      emergencyContactCount: 1,
      encryptedFieldCount: 1,
    });
    const score = securityScore(checks);
    expect(score).toBe(84);
    const band = securityBand(score, checks);
    expect(band.label).toBe("At risk");
    expect(band.tone).toBe("danger");
  });

  it("scores a fully protected account at 100 (Strong)", () => {
    const checks = securityChecks({
      mfaEnabled: true,
      emailVerified: true,
      alternateEmail: "backup@example.com",
      beneficiaryCount: 2,
      activeBeneficiaryCount: 1,
      pendingBeneficiaryCount: 1,
      planFinalized: true,
      deadManSwitch: makeDms(),
      emergencyContactCount: 1,
      encryptedFieldCount: 3,
    });
    expect(securityScore(checks)).toBe(100);
    expect(securityBand(100, checks)).toMatchObject({ label: "Strong", tone: "success" });
  });

  it("counts only real encrypted fields and ZK files", () => {
    const base = {
      estimatedValue: null,
      currency: "INR",
      notes: null,
      profile: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const assets: AssetWithAssignments[] = [
      {
        asset: {
          ...base,
          id: "p1",
          kind: "PHYSICAL_ASSET",
          name: "Watch",
          category: "GOLD_JEWELRY",
          description: null,
          location: null,
          ownershipDetails: null,
        },
        assignments: [],
        allocatedPercentage: 0,
        remainingPercentage: 100,
      },
      {
        asset: {
          ...base,
          id: "f1",
          kind: "FINANCIAL_ASSET",
          name: "Bank",
          category: "BANK_ACCOUNT",
          institution: null,
          hasAccountNumber: true,
          hasPolicyNumber: false,
        },
        assignments: [],
        allocatedPercentage: 0,
        remainingPercentage: 100,
      },
      {
        asset: {
          ...base,
          id: "d1",
          kind: "DIGITAL_ASSET",
          name: "Email",
          category: "OTHER",
          platform: null,
          username: null,
          hasCredentials: true,
          hasRecoveryInfo: true,
        },
        assignments: [],
        allocatedPercentage: 0,
        remainingPercentage: 100,
      },
    ];
    const documents = [
      { id: "doc1", name: "plain.pdf" },
      { id: "doc2", name: "deed.zk.txt" },
    ] as DocumentSummary[];

    expect(
      countEncryptedFields({
        hasIdentificationDetails: true,
        assets,
        documents,
      }),
    ).toBe(5);
    expect(
      countEncryptedFields({
        hasIdentificationDetails: false,
        assets: [assets[0]!],
        documents: [documents[0]!],
      }),
    ).toBe(0);
  });
});
