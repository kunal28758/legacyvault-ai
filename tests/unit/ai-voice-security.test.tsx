import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CopilotActionCard } from "@/components/ai/copilot-action-card";
import { AIChat } from "@/components/ai/ai-chat";
import { Providers } from "@/components/providers";
import {
  assertValidCopilotConfirmation,
  consumeVerifiedCopilotJtiAsync,
  sealCopilotConfirmation,
  setCopilotReplayStore,
  stripSecretsFromAiText,
} from "@/lib/ai/command-confirmation";
import { ApiError } from "@/lib/api/errors";
import { ndjsonStreamResponse } from "@/lib/api/ndjson-stream";
import type { AIStream } from "@/lib/ai/provider";
import { stripMarkdownForSpeech, writeVoicePreferences } from "@/lib/client/speech";
import type { CopilotCommandResult } from "@/lib/types/ai";
import { isSafePublicHttpsUrl } from "@/lib/validators/user.validators";

vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({
    loaded: true,
    __internal_openReverification: vi.fn(),
  }),
}));

const voiceTestState = vi.hoisted(() => ({
  onTranscript: null as null | ((text: string) => void),
  onRecordingEnd: null as null | ((hadSpeech: boolean) => void),
}));

vi.mock("@/components/ai/voice-input-button", () => ({
  useSpeechRecognitionSupported: () => true,
  VoiceInputButton: ({
    onTranscript,
    onRecordingEnd,
  }: {
    onTranscript: (text: string) => void;
    onRecordingEnd?: (hadSpeech: boolean) => void;
  }) => {
    voiceTestState.onTranscript = onTranscript;
    voiceTestState.onRecordingEnd = onRecordingEnd ?? null;
    return <button type="button">Mic</button>;
  },
}));

describe("AI Assistant & Voice Security", () => {
  beforeEach(() => {
    vi.stubGlobal("HTMLElement", window.HTMLElement);
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.matchMedia =
      window.matchMedia ||
      ((query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList);
    writeVoicePreferences({
      lang: "en-IN",
      rate: 1,
      voiceURI: "",
      autoSendVoice: true,
      speakReplies: false,
    });
  });

  it("binds Copilot confirmations to user, session, kind, parameters, expiry, and single-use consumption", async () => {
    const now = 1_700_000_000_000;
    const { token } = sealCopilotConfirmation({
      userId: "user_1",
      sessionId: "sess_1",
      kind: "dms_control",
      params: { action: "cancel_escalation" },
      nowMs: now,
    });

    // Wrong user rejected
    expect(() =>
      assertValidCopilotConfirmation({
        token,
        userId: "user_2",
        sessionId: "sess_1",
        kind: "dms_control",
        params: { action: "cancel_escalation" },
        nowMs: now + 1000,
      }),
    ).toThrow(ApiError);

    // Wrong session rejected
    expect(() =>
      assertValidCopilotConfirmation({
        token,
        userId: "user_1",
        sessionId: "sess_other",
        kind: "dms_control",
        params: { action: "cancel_escalation" },
        nowMs: now + 1000,
      }),
    ).toThrow(ApiError);

    // Modified parameters rejected
    expect(() =>
      assertValidCopilotConfirmation({
        token,
        userId: "user_1",
        sessionId: "sess_1",
        kind: "dms_control",
        params: { action: "pause" },
        nowMs: now + 1000,
      }),
    ).toThrow(ApiError);

    // Expired rejected
    expect(() =>
      assertValidCopilotConfirmation({
        token,
        userId: "user_1",
        sessionId: "sess_1",
        kind: "dms_control",
        params: { action: "cancel_escalation" },
        nowMs: now + 11 * 60_000,
      }),
    ).toThrow(ApiError);

    // Valid single-use verification passes once, then replay is rejected
    const seen = new Set<string>();
    setCopilotReplayStore({
      async consume(jti) {
        if (seen.has(jti)) return false;
        seen.add(jti);
        return true;
      },
    });
    const first = assertValidCopilotConfirmation({
      token,
      userId: "user_1",
      sessionId: "sess_1",
      kind: "dms_control",
      params: { action: "cancel_escalation" },
      nowMs: now + 1000,
    });
    expect(first.jti).toBeTruthy();
    await consumeVerifiedCopilotJtiAsync(first.jti, first.exp);

    await expect(consumeVerifiedCopilotJtiAsync(first.jti, first.exp)).rejects.toThrow(
      /already used/i,
    );
  });

  it("blocks hands-free spoken 'yes' confirmation on sensitive DMS control commands while allowing voice cancel", async () => {
    let pauseCalled = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/ai/assistant/command")) {
          const plan: CopilotCommandResult = {
            kind: "dms_control",
            reply: "Ready to pause your Dead Man's Switch.",
            actionSummary: "Pause DMS",
            navigateRoute: null,
            navigateLabel: "",
            willDraft: null,
            willAction: null,
            beneficiary: null,
            inviteBeneficiary: null,
            asset: null,
            assignment: null,
            dmsControl: { action: "pause" },
            emergencyContact: null,
            emergencyDecision: null,
            lifeEvent: null,
            notifications: null,
            documentAnalysis: null,
            compareDocuments: null,
            askDocument: null,
            shareDocument: null,
            advisorReview: null,
            exportAccount: null,
            assignVideo: null,
            missingFields: [],
            quickChips: [],
            provider: "openai",
            model: "gpt-4o-mini",
          };
          return new Response(
            JSON.stringify({ success: true, data: plan, meta: { correlationId: "t" } }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        if (String(url).includes("/dead-man-switch/pause")) {
          pauseCalled = true;
        }
        return new Response(
          JSON.stringify({ success: true, data: {}, meta: { correlationId: "t" } }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }),
    );

    render(
      <Providers>
        <AIChat
          endpoint="/api/v1/ai/assistant"
          commandEndpoint="/api/v1/ai/assistant/command"
          actionMode
          buildBody={(message, history) => ({ message, history })}
          suggestions={[]}
          placeholder="Ask anything…"
          emptyTitle="Legacy Assistant"
          emptyDescription="Ready"
        />
      </Providers>,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Pause my Dead Man's Switch" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await screen.findByText(/Hands-free voice confirmation is disabled/i);

    // User says "yes" via microphone — MUST NOT trigger pause!
    voiceTestState.onTranscript?.("yes");
    voiceTestState.onRecordingEnd?.(true);
    await new Promise((r) => setTimeout(r, 140));
    expect(pauseCalled).toBe(false);
    expect(screen.getByRole("button", { name: "Confirm Switch Update" })).toBeVisible();

    // Saying "cancel" still dismisses safely without mutation.
    voiceTestState.onTranscript?.("cancel");
    voiceTestState.onRecordingEnd?.(true);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Confirm Switch Update" }),
      ).not.toBeInTheDocument(),
    );
    expect(pauseCalled).toBe(false);
  });

  it("shows MFA setup action and never reports false success when backend rejects DMS command with MFA_SETUP_REQUIRED", async () => {
    const onExecuted = vi.fn();
    const onNavigate = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              success: false,
              error: {
                code: "MFA_SETUP_REQUIRED",
                message:
                  "Enable two-factor authentication before changing Dead Man's Switch controls.",
                details: { setupUrl: "/settings?tab=security" },
              },
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    const plan: CopilotCommandResult = {
      kind: "dms_control",
      reply: "Ready to cancel escalation.",
      actionSummary: "Cancel escalation",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: null,
      willAction: null,
      beneficiary: null,
      inviteBeneficiary: null,
      asset: null,
      assignment: null,
      dmsControl: { action: "cancel_escalation" },
      emergencyContact: null,
      emergencyDecision: null,
      lifeEvent: null,
      notifications: null,
      documentAnalysis: null,
      compareDocuments: null,
      askDocument: null,
      shareDocument: null,
      advisorReview: null,
      exportAccount: null,
      assignVideo: null,
      missingFields: [],
      quickChips: [],
      provider: "openai",
      model: "gpt-4o-mini",
    };

    render(<CopilotActionCard plan={plan} onExecuted={onExecuted} onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole("button", { name: "Confirm Switch Update" }));

    await screen.findByText(/Enable two-factor authentication/i);
    expect(onExecuted).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Set up two-factor authentication" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings?tab=security");
  });

  it("redacts OTPs, JWTs, API keys, and TOTP URIs from AI replies and speech synthesis", () => {
    const leaky =
      "Your verification code is: 998877 and otpauth://totp/Test?secret=ABCDEF1234 and sk_live_secret123456789 and eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhIjoxfQ.sig";

    const cleanText = stripSecretsFromAiText(leaky);
    expect(cleanText).not.toContain("998877");
    expect(cleanText).not.toContain("otpauth://");
    expect(cleanText).not.toContain("ABCDEF1234");
    expect(cleanText).not.toContain("sk_live_secret123456789");
    expect(cleanText).not.toContain("eyJhbGci");

    const spoken = stripMarkdownForSpeech(leaky);
    expect(spoken).not.toContain("998877");
    expect(spoken).not.toContain("otpauth://");
    expect(spoken).not.toContain("ABCDEF1234");
    expect(spoken).not.toContain("sk_live_secret123456789");
    expect(spoken).not.toContain("eyJhbGci");
  });

  it("redacts split-chunk secrets inside ndjsonStreamResponse without altering normal deltas", async () => {
    const stream: AIStream = {
      provider: "openai",
      model: "gpt-4o-mini",
      deltas: (async function* () {
        yield "Here is your link: otpauth://totp/";
        yield "LegacyVault?secret=TOPSECRET999 and ";
        yield "ordinary text.";
      })(),
      result: Promise.resolve({
        text: "",
        truncated: false,
        usage: { inputTokens: 1, outputTokens: 1 },
      }),
    };

    const body = await ndjsonStreamResponse(stream, async () => undefined).text();
    expect(body).not.toContain("otpauth://");
    expect(body).not.toContain("TOPSECRET999");
    expect(body).toContain("[redacted-authenticator-uri]");
    expect(body).toContain("ordinary text.");
  });

  it("blocks IPv6 loopback, RFC1918, CGNAT, and link-local SSRF webhook targets while allowing public HTTPS hosts", () => {
    expect(isSafePublicHttpsUrl("https://[::1]/hook")).toBe(false);
    expect(isSafePublicHttpsUrl("https://[::ffff:127.0.0.1]/hook")).toBe(false);
    expect(isSafePublicHttpsUrl("https://[::7f00:1]/hook")).toBe(false);
    expect(isSafePublicHttpsUrl("https://[fe81::1]/hook")).toBe(false);
    expect(isSafePublicHttpsUrl("https://[64:ff9b::127.0.0.1]/hook")).toBe(false);
    expect(isSafePublicHttpsUrl("https://[2002:7f00:0001::]/hook")).toBe(false);
    expect(isSafePublicHttpsUrl("https://192.0.0.1/reserved")).toBe(false);
    expect(isSafePublicHttpsUrl("https://198.18.0.1/bench")).toBe(false);
    expect(isSafePublicHttpsUrl("https://172.17.0.1/internal")).toBe(false);
    expect(isSafePublicHttpsUrl("https://127.0.0.2/admin")).toBe(false);
    expect(isSafePublicHttpsUrl("https://100.64.0.1/cgnat")).toBe(false);
    expect(isSafePublicHttpsUrl("https://0.0.0.0/zero")).toBe(false);
    expect(isSafePublicHttpsUrl("http://hooks.example.com/insecure")).toBe(false);
    expect(isSafePublicHttpsUrl("https://hooks.example.com/legacyvault")).toBe(true);
    expect(isSafePublicHttpsUrl("https://fdic.gov/webhook")).toBe(true);
  });

  it("enforces distributed replay rejection and fails closed on replay store outage", async () => {
    const { consumeVerifiedCopilotJtiAsync, requiredStepUpForCopilot, setCopilotReplayStore } =
      await import("@/lib/ai/command-confirmation");

    expect(requiredStepUpForCopilot("will_action", { action: "finalize_plan" })).toEqual({
      mfaPolicy: "if_enrolled",
      reverification: "multi_factor",
    });
    expect(requiredStepUpForCopilot("advisor_review")).toEqual({
      mfaPolicy: "if_enrolled",
      reverification: "multi_factor",
    });
    expect(requiredStepUpForCopilot("share_document")).toEqual({
      mfaPolicy: "if_enrolled",
      reverification: "multi_factor",
    });

    const seen = new Set<string>();
    setCopilotReplayStore({
      async consume(jti) {
        if (seen.has(jti)) return false;
        seen.add(jti);
        return true;
      },
    });
    const jti = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    await consumeVerifiedCopilotJtiAsync(jti, Date.now() + 60_000);
    await expect(consumeVerifiedCopilotJtiAsync(jti, Date.now() + 60_000)).rejects.toThrow(
      /already used/i,
    );

    setCopilotReplayStore({
      async consume() {
        throw new Error("db down");
      },
    });
    await expect(
      consumeVerifiedCopilotJtiAsync("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", Date.now() + 60_000),
    ).rejects.toThrow(/temporarily unavailable/i);
  });

  it("preserves single-use confirmation token when step-up reverification fails/cancels before succeeding", async () => {
    const { requiredStepUpForCopilot } = await import("@/lib/ai/command-confirmation");
    const seen = new Set<string>();
    setCopilotReplayStore({
      async consume(jti) {
        if (seen.has(jti)) return false;
        seen.add(jti);
        return true;
      },
    });

    const now = 1_700_000_000_000;
    const { token } = sealCopilotConfirmation({
      userId: "user_1",
      sessionId: "sess_1",
      kind: "dms_control",
      params: { action: "pause" },
      nowMs: now,
    });

    // Simulate failed step-up check after validation (token NOT consumed):
    const validated = assertValidCopilotConfirmation({
      token,
      userId: "user_1",
      sessionId: "sess_1",
      kind: "dms_control",
      params: { action: "pause" },
      nowMs: now + 1000,
    });
    expect(requiredStepUpForCopilot("dms_control", { action: "pause" })).toEqual({
      mfaPolicy: "required",
      reverification: "multi_factor",
    });

    // Token still valid on retry once step-up completes:
    const retried = assertValidCopilotConfirmation({
      token,
      userId: "user_1",
      sessionId: "sess_1",
      kind: "dms_control",
      params: { action: "pause" },
      nowMs: now + 2000,
    });
    expect(retried.jti).toBe(validated.jti);
    await consumeVerifiedCopilotJtiAsync(retried.jti, retried.exp);

    // Subsequent replay after consumption fails cleanly:
    expect(() =>
      assertValidCopilotConfirmation({
        token,
        userId: "user_1",
        sessionId: "sess_1",
        kind: "dms_control",
        params: { action: "pause" },
        nowMs: now + 3000,
      }),
    ).toThrow(/already used/i);
  });
});
