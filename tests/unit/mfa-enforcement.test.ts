// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { setRateLimitStore } from "@/lib/security/rate-limit";

import { POST as cancelEscalation } from "@/app/api/v1/dead-man-switch/cancel-escalation/route";
import { POST as checkIn } from "@/app/api/v1/dead-man-switch/check-in/route";
import { POST as disableSwitch } from "@/app/api/v1/dead-man-switch/disable/route";
import { POST as pauseSwitch } from "@/app/api/v1/dead-man-switch/pause/route";
import { POST as resumeSwitch } from "@/app/api/v1/dead-man-switch/resume/route";
import { POST as configureSwitch } from "@/app/api/v1/dead-man-switch/route";
import { POST as revokeOtherSessions } from "@/app/api/v1/users/me/revoke-other-sessions/route";
import { GET as getSecurityStatus } from "@/app/api/v1/users/me/security-status/route";

const dmsRepoMocks = vi.hoisted(() => ({
  status: null as string | null,
}));

const sessionMocks = vi.hoisted(() => ({
  currentSessionId: "sess_current",
  revokedIds: [] as string[],
  activeSessions: [{ id: "sess_current" }, { id: "sess_other_1" }] as Array<{ id: string }>,
}));

const state = vi.hoisted(() => ({
  user: null as AppUser | null,
  clerkUser: null as null | {
    id: string;
    twoFactorEnabled: boolean;
    totpEnabled: boolean;
    backupCodeEnabled: boolean;
  },
  clerkError: null as Error | null,
  factorVerificationAge: [0, 0] as [number, number] | null,
  auditRows: [] as Array<Record<string, unknown>>,
  mirrorUpdates: [] as Array<{ userId: string; mfaEnabled: boolean }>,
  serviceCalls: [] as string[],
}));

vi.mock("@/lib/auth/require-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/require-user")>();
  return {
    ...actual,
    requireUser: async () => {
      if (!state.user) throw ApiError.unauthenticated();
      return state.user;
    },
  };
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({
    sessionId: sessionMocks.currentSessionId,
    has: ({ reverification }: { reverification: string }) => {
      if (!state.factorVerificationAge) return false;
      const [f1, f2] = state.factorVerificationAge;
      if (reverification === "strict") return f1 !== -1 && f1 < 10;
      if (reverification === "strict_mfa") {
        // Reproduces Clerk's actual runtime behavior: factor2Age === -1 falls back to factor1!
        if (f2 === -1) return f1 !== -1 && f1 < 10;
        return f1 !== -1 && f1 < 10 && f2 !== -1 && f2 < 10;
      }
      return false;
    },
    factorVerificationAge: state.factorVerificationAge,
  }),
  clerkClient: async () => ({
    users: {
      getUser: async () => {
        if (state.clerkError) throw state.clerkError;
        return state.clerkUser;
      },
    },
    sessions: {
      getSessionList: async () => ({
        data: sessionMocks.activeSessions,
        totalCount: sessionMocks.activeSessions.length,
      }),
      revokeSession: async (id: string) => {
        sessionMocks.revokedIds.push(id);
        return { id, status: "revoked" };
      },
    },
  }),
}));

vi.mock("@/lib/repositories/dms.repository", () => ({
  findForUser: async () =>
    dmsRepoMocks.status ? { status: dmsRepoMocks.status, recovery_hold_until: null } : null,
}));

vi.mock("@/lib/db/server", () => ({
  createServiceClient: () => ({
    from: () => ({
      update: (payload: { mfa_enabled: boolean }) => ({
        eq: async (_col: string, id: string) => {
          state.mirrorUpdates.push({ userId: id, mfaEnabled: payload.mfa_enabled });
          return { error: null };
        },
      }),
    }),
  }),
  createUserClient: async () => ({
    rpc: async (fn: string) => {
      state.serviceCalls.push(fn);
      return { error: null };
    },
  }),
}));

vi.mock("@/lib/audit/audit.service", () => ({
  audit: {
    log: async (entry: Record<string, unknown>) => {
      state.auditRows.push(entry);
    },
  },
}));

vi.mock("@/lib/services/dms.service", () => ({
  configure: async () => {
    state.serviceCalls.push("configure");
    return { id: "dms_1", status: "ACTIVE" };
  },
  checkIn: async () => {
    state.serviceCalls.push("checkIn");
    return { id: "dms_1", status: "ACTIVE" };
  },
  pause: async () => {
    state.serviceCalls.push("pause");
    return { id: "dms_1", status: "PAUSED" };
  },
  resume: async () => {
    state.serviceCalls.push("resume");
    return { id: "dms_1", status: "ACTIVE" };
  },
  disable: async () => {
    state.serviceCalls.push("disable");
    return { id: "dms_1", status: "INACTIVE" };
  },
  cancelEscalation: async () => {
    state.serviceCalls.push("cancelEscalation");
    return { id: "dms_1", status: "ACTIVE" };
  },
}));

const BASE_CONFIG = {
  inactivityPeriodDays: 30,
  checkInFrequencyDays: 7,
  escalationDelayHours: 24,
  escalationRules: { steps: 1 },
  contactBeneficiaryIds: ["11111111-1111-4111-8111-111111111111"],
  releaseScope: { documents: [], assets: [], videos: [], planSections: [] },
};

function postJson(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Sec-Fetch-Site": "same-origin",
    },
    body: JSON.stringify(body),
  });
}

describe("Mandatory MFA and step-up reverification enforcement on DMS routes", () => {
  beforeEach(() => {
    setRateLimitStore({ hit: async () => ({ allowed: true, count: 1 }) });
    state.user = {
      id: "user_1",
      clerkUserId: "clerk_1",
      email: "owner@example.com",
      emailVerified: true,
      name: "Owner",
      mfaEnabled: false,
      role: "USER",
      onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
      deletionRequestedAt: null,
    };
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: false,
      totpEnabled: false,
      backupCodeEnabled: false,
    };
    state.clerkError = null;
    state.factorVerificationAge = [0, 0];
    state.auditRows = [];
    state.mirrorUpdates = [];
    state.serviceCalls = [];
    dmsRepoMocks.status = null;
    sessionMocks.revokedIds = [];
    sessionMocks.activeSessions = [{ id: "sess_current" }, { id: "sess_other_1" }];
  });

  it("blocks DMS configure, pause, resume, disable, and cancel-escalation when MFA is not enrolled", async () => {
    // Even if factor1 is fresh (`[0, -1]`) so Clerk's strict_mfa alone would pass!
    state.factorVerificationAge = [0, -1];

    const routes: Array<[string, (req: Request) => Promise<Response>, unknown]> = [
      ["configure", configureSwitch, BASE_CONFIG],
      ["pause", pauseSwitch, { confirmed: true }],
      ["resume", resumeSwitch, { confirmed: true }],
      ["disable", disableSwitch, { confirmed: true }],
      ["cancel", cancelEscalation, { confirmed: true }],
    ];

    for (const [label, handler, payload] of routes) {
      const response = await handler(postJson(`http://localhost/api/v1/dms/${label}`, payload));
      const body = (await response.json()) as { success: false; error: { code: string } };
      expect(response.status, label).toBe(403);
      expect(body.error.code, label).toBe("MFA_SETUP_REQUIRED");
    }

    expect(state.serviceCalls).toEqual([]);
    expect(state.auditRows.length).toBe(5);
    expect(state.auditRows.every((row) => row.outcome === "DENIED")).toBe(true);
  });

  it("converges a stale DB mfa_enabled=true mirror back to false and denies activation", async () => {
    state.user!.mfaEnabled = true;
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: false,
      totpEnabled: false,
      backupCodeEnabled: false,
    };

    const response = await configureSwitch(
      postJson("http://localhost/api/v1/dead-man-switch", BASE_CONFIG),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(403);
    expect(body.error.code).toBe("MFA_SETUP_REQUIRED");
    expect(state.mirrorUpdates).toEqual([{ userId: "user_1", mfaEnabled: false }]);
    expect(state.serviceCalls).toEqual([]);
  });

  it("rejects MFA-enrolled user who only verified factor-1 (closing Clerk factor2Age=-1 gap)", async () => {
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: true,
      totpEnabled: true,
      backupCodeEnabled: true,
    };
    state.factorVerificationAge = [0, -1];

    for (const [label, handler, payload] of [
      ["configure", configureSwitch, BASE_CONFIG],
      ["cancel", cancelEscalation, { confirmed: true }],
      ["check-in", checkIn, { confirmed: true }],
    ] as const) {
      const res = await handler(postJson(`http://localhost/api/v1/dms/${label}`, payload));
      const json = (await res.json()) as { error: { code: string; details?: { level?: string } } };
      expect(res.status, label).toBe(403);
      expect(json.error.code, label).toBe("REVERIFICATION_REQUIRED");
      expect(json.error.details?.level, label).toBe("multi_factor");
    }
    expect(state.serviceCalls).toEqual([]);
  });

  it("returns REVERIFICATION_EXPIRED when factor verification window lapsed", async () => {
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: true,
      totpEnabled: true,
      backupCodeEnabled: true,
    };
    state.factorVerificationAge = [1, 14];

    const res = await cancelEscalation(
      postJson("http://localhost/api/v1/dead-man-switch/cancel-escalation", { confirmed: true }),
    );
    const json = (await res.json()) as { error: { code: string } };
    expect(res.status).toBe(403);
    expect(json.error.code).toBe("REVERIFICATION_EXPIRED");
    expect(state.serviceCalls).toEqual([]);
  });

  it("allows properly MFA-enrolled and freshly step-up verified owner", async () => {
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: true,
      totpEnabled: true,
      backupCodeEnabled: false,
    };
    state.factorVerificationAge = [1, 1];

    const res = await configureSwitch(
      postJson("http://localhost/api/v1/dead-man-switch", BASE_CONFIG),
    );
    const json = (await res.json()) as { success: boolean };
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(state.serviceCalls).toEqual(["configure"]);
  });

  it("fails closed with 503 AUTH_PROVIDER_UNAVAILABLE when Clerk fails", async () => {
    state.clerkError = new Error("Clerk API timeout");
    state.factorVerificationAge = [0, 0];

    const res = await configureSwitch(
      postJson("http://localhost/api/v1/dead-man-switch", BASE_CONFIG),
    );
    const json = (await res.json()) as { error: { code: string } };
    expect(res.status).toBe(503);
    expect(json.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
    expect(state.serviceCalls).toEqual([]);
  });

  it("allows legacy non-MFA proof-of-life check-in with fresh factor-1 verification", async () => {
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: false,
      totpEnabled: false,
      backupCodeEnabled: false,
    };
    state.factorVerificationAge = [1, -1];

    const res = await checkIn(
      postJson("http://localhost/api/v1/dead-man-switch/check-in", { confirmed: true }),
    );
    expect(res.status).toBe(200);
    expect(state.serviceCalls).toEqual(["checkIn"]);
  });

  it("reports dmsRequiresMfa=true when switch is in REMINDER_SENT and revokes other active sessions safely", async () => {
    dmsRepoMocks.status = "REMINDER_SENT";
    state.clerkUser = {
      id: "clerk_1",
      twoFactorEnabled: true,
      totpEnabled: true,
      backupCodeEnabled: true,
    };
    state.factorVerificationAge = [1, 1];
    sessionMocks.activeSessions = [
      { id: "sess_current" },
      { id: "sess_other_1" },
      { id: "sess_other_2" },
    ];

    const statusRes = await getSecurityStatus(
      new Request("http://localhost/api/v1/users/me/security-status"),
    );
    const statusJson = (await statusRes.json()) as {
      data: { dmsStatus: string; dmsRequiresMfa: boolean; activeSessionsCount: number };
    };
    expect(statusRes.status).toBe(200);
    expect(statusJson.data.dmsStatus).toBe("REMINDER_SENT");
    expect(statusJson.data.dmsRequiresMfa).toBe(true);
    expect(statusJson.data.activeSessionsCount).toBe(3);

    const revokeRes = await revokeOtherSessions(
      postJson("http://localhost/api/v1/users/me/revoke-other-sessions", {}),
    );
    const revokeJson = (await revokeRes.json()) as { data: { revokedCount: number } };
    expect(revokeRes.status).toBe(200);
    expect(revokeJson.data.revokedCount).toBe(2);
    expect(sessionMocks.revokedIds).toEqual(["sess_other_1", "sess_other_2"]);
  });
});
