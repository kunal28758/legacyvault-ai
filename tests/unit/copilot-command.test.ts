// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setAIProviderForTesting } from "@/lib/ai";
import type { AIProvider } from "@/lib/ai/provider";
import { ApiError } from "@/lib/api/errors";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { describeCurrentPath } from "@/lib/services/ai/assistant.service";
import { RATE_LIMIT_POLICIES, setRateLimitStore } from "@/lib/security/rate-limit";

import { POST } from "@/app/api/v1/ai/assistant/command/route";

const session = vi.hoisted(() => ({ user: null as AppUser | null }));
const mockOverview = vi.hoisted(() => ({
  calls: 0,
  lastSystem: "",
  interactions: [] as Record<string, unknown>[],
  audits: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/auth/require-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/require-user")>();
  return {
    ...actual,
    requireUser: async () => {
      if (!session.user) throw ApiError.unauthenticated();
      return session.user;
    },
  };
});

vi.mock("@/lib/audit/audit.service", () => ({
  audit: {
    log: async (entry: Record<string, unknown>) => {
      mockOverview.audits.push(entry);
    },
    diff: () => ({}),
    redact: (value: unknown) => value,
  },
  recordAudit: async () => undefined,
}));

vi.mock("@/lib/db/server", () => ({
  createUserClient: async () => ({
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (val: { data: unknown[]; count: number; error: null }) => void) =>
          resolve({ data: [], count: 0, error: null }),
      };
      return chain;
    },
  }),
  createServiceClient: () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        mockOverview.interactions.push(row);
        return {
          select: () => ({
            single: async () => ({ data: { id: "int-1" }, error: null }),
          }),
        };
      },
    }),
  }),
}));

vi.mock("@/lib/services/intelligence.service", () => ({
  loadLegacyIntelligence: async () => ({
    open: [],
    resolved: [],
    byResource: new Map(),
    counts: { high: 0, medium: 0, low: 0 },
  }),
  describeForAssistant: () => "System-detected findings: none.",
}));

let nextStructuredResult: unknown = {
  kind: "answer",
  reply: "You can start by adding a beneficiary.",
  actionSummary: "",
  navigateRoute: null,
  navigateLabel: "",
  willDraft: null,
  beneficiary: null,
  asset: null,
  missingFields: [],
  quickChips: ["Draft my will"],
};

const provider: AIProvider = {
  name: "gemini",
  model: "gemini-2.5-flash",
  capabilities: {
    imageTypes: [],
    maxImages: 0,
    maxInlineBytes: 0,
    pdf: false,
    structured: true,
  },
  generateText: async () => {
    throw new Error("not used");
  },
  generateStructured: async ({ schema, system }) => {
    mockOverview.calls += 1;
    mockOverview.lastSystem = system;
    const data = schema.parse(nextStructuredResult);
    return {
      data,
      usage: { inputTokens: 120, outputTokens: 80 },
      provider: "gemini",
      model: "gemini-2.5-flash",
    };
  },
  stream: async () => {
    throw new Error("not used");
  },
  ping: async () => undefined,
};

const counts = new Map<string, number>();
const USER: AppUser = {
  id: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "user_cmd",
  email: "cmd@example.com",
  emailVerified: true,
  name: "Command Tester",
  mfaEnabled: false,
  role: "USER",
  onboardingCompletedAt: new Date().toISOString(),
  deletionRequestedAt: null,
};

function postCommand(
  body: unknown,
  headers: Record<string, string> = { "sec-fetch-site": "same-origin" },
) {
  return POST(
    new Request("http://localhost:3000/api/v1/ai/assistant/command", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  counts.clear();
  mockOverview.calls = 0;
  mockOverview.interactions.length = 0;
  mockOverview.audits.length = 0;
  session.user = USER;
  setAIProviderForTesting(provider);
  setRateLimitStore({
    async hit(key, _windowStart, limit) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { allowed: count <= limit, count };
    },
  });
});

afterEach(() => {
  setAIProviderForTesting(null);
});

describe("POST /api/v1/ai/assistant/command", () => {
  it("refuses unauthenticated callers, cross-origin requests, and invalid payloads before invoking AI", async () => {
    session.user = null;
    const unauth = await postCommand({ message: "Meri will banao" });
    expect(unauth.status).toBe(401);

    session.user = USER;
    const crossOrigin = await postCommand(
      { message: "Meri will banao" },
      { "sec-fetch-site": "cross-site" },
    );
    expect(crossOrigin.status).toBe(403);

    const invalid = await postCommand({ message: "   " });
    expect(invalid.status).toBe(422);

    expect(mockOverview.calls).toBe(0);
  });

  it("enforces the ai rate-limit policy", async () => {
    for (let i = 0; i < RATE_LIMIT_POLICIES.ai.limit; i += 1) {
      const ok = await postCommand({ message: `Turn ${i}` });
      expect(ok.status).toBe(200);
    }
    const limited = await postCommand({ message: "One too many" });
    expect(limited.status).toBe(429);
  });

  it("plans a will draft proposal cleanly and falls back to the spoken message if input is empty", async () => {
    nextStructuredResult = {
      kind: "generate_will_draft",
      reply: "Maine aapka will draft preview ready kar diya hai. Review karke confirm karein.",
      actionSummary: "Generate AI will draft",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: { input: "", instructions: "Plain language", jurisdiction: "India" },
      beneficiary: null,
      asset: null,
      missingFields: [],
      quickChips: ["Equal split"],
    };

    const res = await postCommand({
      message: "Meri will banao India ke liye aur meri wife Priya ko ghar de do",
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      kind: "generate_will_draft",
      provider: "gemini",
      model: "gemini-2.5-flash",
      willDraft: {
        input: "Meri will banao India ke liye aur meri wife Priya ko ghar de do",
        instructions: "Plain language",
        jurisdiction: "India",
      },
    });
    expect(mockOverview.interactions[0]).toMatchObject({
      session_type: "ASSISTANT",
      output_summary: "planned:generate_will_draft",
    });
  });

  it("normalizes Hinglish beneficiary relationships and asset categories/currencies", async () => {
    nextStructuredResult = {
      kind: "create_beneficiary",
      reply: "Priya ko spouse ke roop mein add karne ke liye confirm karein.",
      actionSummary: "",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: null,
      beneficiary: {
        name: "Priya Sharma",
        relationship: "patni",
        email: "PRIYA@EXAMPLE.COM",
        phone: "",
        notes: "",
      },
      asset: null,
      missingFields: [],
      quickChips: [],
    };

    const benRes = await postCommand({ message: "Meri patni Priya Sharma ko add karo" });
    expect(benRes.status).toBe(200);
    const benJson = (await benRes.json()) as { data: { beneficiary: Record<string, unknown> } };
    expect(benJson.data.beneficiary).toMatchObject({
      name: "Priya Sharma",
      relationship: "Spouse",
      email: "priya@example.com",
    });

    nextStructuredResult = {
      kind: "create_asset",
      reply: "Bank asset add karne ke liye details check karein.",
      actionSummary: "",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: null,
      beneficiary: null,
      asset: {
        assetType: "financial",
        name: "HDFC Savings",
        category: "bank account",
        estimatedValue: 500000,
        currency: "rs",
        institution: "HDFC Bank",
        location: "",
        platform: "",
        notes: "",
      },
      missingFields: [],
      quickChips: [],
    };

    const assetRes = await postCommand({
      message: "HDFC bank account add karo 5 lakh rupaye ka",
    });
    expect(assetRes.status).toBe(200);
    const assetJson = (await assetRes.json()) as { data: { asset: Record<string, unknown> } };
    expect(assetJson.data.asset).toMatchObject({
      assetType: "financial",
      name: "HDFC Savings",
      category: "BANK_ACCOUNT",
      estimatedValue: 500000,
      currency: "INR",
      institution: "HDFC Bank",
    });
  });

  it("attaches safe page context without UUIDs and normalizes Phase 2 action plans", async () => {
    expect(
      describeCurrentPath("/assets/financial/550e8400-e29b-41d4-a716-446655440000?tab=1"),
    ).toBe("Current page context: Financial Assets (/assets/financial)");

    nextStructuredResult = {
      kind: "record_life_event",
      reply: "Recording your property event.",
      actionSummary: "",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: null,
      beneficiary: null,
      asset: null,
      assignment: null,
      emergencyContact: null,
      lifeEvent: { eventType: "PROPERTY", occurredOn: "not-a-date" },
      notifications: null,
      documentAnalysis: null,
      missingFields: [],
      quickChips: [],
    };

    const evtRes = await postCommand({
      message: "Bought a new house",
      currentPath: "/life-events",
    });
    expect(evtRes.status).toBe(200);
    expect(mockOverview.lastSystem).toContain("Current page context: Life Events (/life-events)");
    const evtJson = (await evtRes.json()) as { data: { lifeEvent: Record<string, unknown> } };
    expect(evtJson.data.lifeEvent).toEqual({ eventType: "PROPERTY", occurredOn: "" });

    nextStructuredResult = {
      kind: "create_emergency_contact",
      reply: "Confirm emergency contact setup.",
      actionSummary: "",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: null,
      beneficiary: null,
      asset: null,
      assignment: null,
      emergencyContact: { beneficiaryHint: "Rahul", onTimeout: "AUTO_GRANT", timeoutHours: null },
      lifeEvent: null,
      notifications: null,
      documentAnalysis: null,
      missingFields: [],
      quickChips: [],
    };
    const eaRes = await postCommand({ message: "Make Rahul emergency contact" });
    expect(eaRes.status).toBe(200);
    const eaJson = (await eaRes.json()) as { data: { emergencyContact: Record<string, unknown> } };
    expect(eaJson.data.emergencyContact).toEqual({
      beneficiaryHint: "Rahul",
      onTimeout: "AUTO_GRANT",
      timeoutHours: 48,
    });
  });

  it("plans and sanitizes Phase 3 commands across wills, documents, DMS, advisor review, and exports", async () => {
    nextStructuredResult = {
      kind: "advisor_review",
      reply: "Review and create advisor link below.",
      advisorReview: {
        advisorName: "Adv. Meera",
        advisorEmail: "  MEERA@LAW.IN ",
        advisorRole: "LEGAL_ADVISOR",
        expiresInDays: 14,
      },
      willDraft: { input: "stale", instructions: "", jurisdiction: "" },
    };

    const advRes = await postCommand({
      message: "Invite my lawyer Meera to review my plan",
      currentPath: "/legacy-plan",
    });
    expect(advRes.status).toBe(200);
    const advJson = (await advRes.json()) as {
      data: {
        willDraft: unknown;
        advisorReview: Record<string, unknown>;
      };
    };
    expect(advJson.data.willDraft).toBeNull();
    expect(advJson.data.advisorReview).toEqual({
      advisorName: "Adv. Meera",
      advisorEmail: "meera@law.in",
      advisorRole: "LEGAL_ADVISOR",
      expiresInDays: 14,
    });

    nextStructuredResult = {
      kind: "dms_control",
      reply: "Confirm pausing Dead Man's Switch.",
      dmsControl: { action: "cancel_escalation" },
    };
    const dmsRes = await postCommand({ message: "Cancel release escalation" });
    expect(dmsRes.status).toBe(200);
    const dmsJson = (await dmsRes.json()) as {
      data: { actionSummary: string; dmsControl: { action: string } };
    };
    expect(dmsJson.data.dmsControl).toEqual({ action: "cancel_escalation" });
    expect(dmsJson.data.actionSummary).toContain("Cancel");

    nextStructuredResult = {
      kind: "will_action",
      reply: "Ready to download your formatted Legacy Plan PDF.",
      willAction: {
        action: "export_plan_pdf",
        draftHint: "",
        instructions: "",
        jurisdiction: "",
        acknowledgeIncomplete: false,
      },
    };
    const pdfRes = await postCommand({ message: "Download Legacy Plan PDF" });
    expect(pdfRes.status).toBe(200);
    const pdfJson = (await pdfRes.json()) as {
      data: { actionSummary: string; willAction: { action: string } };
    };
    expect(pdfJson.data.willAction.action).toBe("export_plan_pdf");
  });
});
