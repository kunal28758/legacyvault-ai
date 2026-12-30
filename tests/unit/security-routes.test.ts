// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  sealCopilotConfirmation,
  setCopilotReplayStore,
} from "@/lib/ai/command-confirmation";
import { ApiError } from "@/lib/api/errors";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { findEncryptedBatch } from "@/lib/repositories/asset.repository";
import { setRateLimitStore } from "@/lib/security/rate-limit";

const state = vi.hoisted(() => ({
  user: null as AppUser | null,
  fresh: true,
  mfaEnrolled: true,
  sessionId: "sess_test_1",
  updated: null as unknown,
  currentBeneficiary: {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Priya",
    email: "old@example.com",
    relationship: "Sister",
    status: "ACTIVE",
  },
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
    sessionId: state.sessionId,
    has: () => state.fresh,
    factorVerificationAge: state.fresh ? [0, 0] : [-1, -1],
  }),
  clerkClient: async () => ({
    users: {
      getUser: async () => ({
        id: "user_sec_route",
        twoFactorEnabled: state.mfaEnrolled,
        totpEnabled: state.mfaEnrolled,
        backupCodeEnabled: false,
      }),
    },
  }),
}));

vi.mock("@/lib/audit/audit.service", () => ({
  audit: { log: async () => undefined, diff: () => ({}), redact: (v: unknown) => v },
  recordAudit: async () => undefined,
}));

vi.mock("@/lib/services/beneficiary.service", () => ({
  getBeneficiary: async () => state.currentBeneficiary,
  updateBeneficiary: async (_user: AppUser, _id: string, body: unknown) => {
    state.updated = body;
    return { ...state.currentBeneficiary, ...(body as object) };
  },
  removeBeneficiary: async () => undefined,
}));

import { POST as confirmRoute } from "@/app/api/v1/ai/assistant/confirm/route";
import { PATCH as patchBeneficiaryRoute } from "@/app/api/v1/beneficiaries/[id]/route";

const OWNER: AppUser = {
  id: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "user_sec_route",
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
  mfaEnabled: true,
  role: "USER",
  onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  deletionRequestedAt: null,
};

const BEN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("security route guards & batch lookup", () => {
  beforeEach(() => {
    state.user = OWNER;
    state.fresh = true;
    state.mfaEnrolled = true;
    state.updated = null;
    setRateLimitStore({ hit: async () => ({ allowed: true, count: 1 }) });
  });

  it("blocks beneficiary email change without fresh MFA step-up and allows non-email edits", async () => {
    state.fresh = false;
    const emailReq = new Request(`http://localhost/api/v1/beneficiaries/${BEN_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: "http://localhost" },
      body: JSON.stringify({ email: "attacker@example.com", confirmed: true }),
    });
    const emailRes = await patchBeneficiaryRoute(emailReq, {
      params: Promise.resolve({ id: BEN_ID }),
    });
    expect(emailRes.status).toBe(403);
    expect(await emailRes.json()).toMatchObject({
      success: false,
      error: { code: "REVERIFICATION_REQUIRED" },
    });
    expect(state.updated).toBeNull();

    const nameReq = new Request(`http://localhost/api/v1/beneficiaries/${BEN_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: "http://localhost" },
      body: JSON.stringify({ name: "Priya Updated", confirmed: true }),
    });
    const nameRes = await patchBeneficiaryRoute(nameReq, {
      params: Promise.resolve({ id: BEN_ID }),
    });
    expect(nameRes.status).toBe(200);
    expect(state.updated).toMatchObject({ name: "Priya Updated" });
  });

  it("does not consume Copilot jti on failed step-up and rejects replay after success", async () => {
    const consumed: string[] = [];
    const seen = new Set<string>();
    setCopilotReplayStore({
      async consume(jti) {
        consumed.push(jti);
        if (seen.has(jti)) return false;
        seen.add(jti);
        return true;
      },
    });

    const { token } = sealCopilotConfirmation({
      userId: OWNER.id,
      sessionId: state.sessionId,
      kind: "dms_control",
      params: { action: "pause" },
    });
    const makeReq = () =>
      new Request("http://localhost/api/v1/ai/assistant/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({
          confirmationToken: token,
          kind: "dms_control",
          params: { action: "pause" },
        }),
      });

    state.fresh = false;
    const blocked = await confirmRoute(makeReq(), { params: Promise.resolve({}) });
    expect(blocked.status).toBe(403);
    expect(consumed).toHaveLength(0);

    state.fresh = true;
    const ok = await confirmRoute(makeReq(), { params: Promise.resolve({}) });
    expect(ok.status).toBe(200);
    expect(consumed).toHaveLength(1);

    const replay = await confirmRoute(makeReq(), { params: Promise.resolve({}) });
    expect(replay.status).toBe(409);
  });

  it("chunks findEncryptedBatch queries at 100 IDs and scopes to owner live rows", async () => {
    const chunks: number[] = [];
    const eqCalls: [string, unknown][] = [];
    const isCalls: [string, unknown][] = [];
    const mockDb = {
      from: () => {
        const chain = {
          select: () => chain,
          eq: (col: string, val: unknown) => {
            eqCalls.push([col, val]);
            return chain;
          },
          is: (col: string, val: unknown) => {
            isCalls.push([col, val]);
            return chain;
          },
          in: async (_col: string, ids: string[]) => {
            chunks.push(ids.length);
            return {
              data: ids.slice(0, 1).map((id) => ({
                id,
                account_number: `enc-${id}`,
                policy_number: null,
              })),
              error: null,
            };
          },
        };
        return chain;
      },
    };

    const ids = Array.from({ length: 205 }, (_, i) => `asset-${i}`);
    const result = await findEncryptedBatch(mockDb as never, OWNER.id, "FINANCIAL_ASSET", ids);
    expect(chunks).toEqual([100, 100, 5]);
    expect(eqCalls.filter(([c, v]) => c === "user_id" && v === OWNER.id)).toHaveLength(3);
    expect(isCalls.filter(([c, v]) => c === "deleted_at" && v === null)).toHaveLength(3);
    expect(result.size).toBe(3);
  });
});
